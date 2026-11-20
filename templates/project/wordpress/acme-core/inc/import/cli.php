<?php
/**
 * wp acme import [--force] | [--new] | [--update=<ключи>] [--dry-run]
 *
 * Ставит контент сайта из content/content.json (его собирает tools/build-content.js): языки Polylang,
 * медиа, разделы, страницы и записи на всех языках со связями переводов, роли служебных страниц,
 * главную и страницу блога, формы Contact Form 7, меню, редиректы, переводы строк интерфейса.
 *
 * Каждая созданная запись получает мету acme_imported и acme_key (стабильный ключ). --force удаляет только
 * их и создаёт заново: записи, созданные владельцем, не трогаются. Без --force повторный запуск отказывается.
 * На работающем сайте вместо --force: --new (только новые записи) и --update (текст выбранных) — sync.php.
 *
 * Здесь — только порядок шагов; каждый шаг живёт в своём файле этой папки и получает данные аргументами.
 * Карты «ключ → ID», которые шаги передают друг другу:
 *   $post_ids [ключ][язык] => ID записи;  $term_ids [ключ][язык] => ID термина;
 *   $media    ключ => [ id, url, sentinel ] (sentinel — временный ID картинки в разметке блоков).
 */

defined( 'ABSPATH' ) || exit;

class Acme_Import_Command {

	/**
	 * Импортирует контент сайта.
	 *
	 * ## OPTIONS
	 *
	 * [--force]
	 * : Удалить ранее импортированное и импортировать заново.
	 *
	 * [--new]
	 * : Работающий сайт: создать только записи, появившиеся в content.json после запуска.
	 *
	 * [--update=<keys>]
	 * : Работающий сайт: переписать текст этих записей (ключи через запятую). Адрес остаётся, старое — в ревизиях.
	 *
	 * [--dry-run]
	 * : С --new или --update: только показать, что изменится.
	 *
	 * @param array $args  Позиционные аргументы.
	 * @param array $assoc Флаги.
	 */
	public function import( $args, $assoc ) {
		$is_forced = ! empty( $assoc['force'] );
		$data      = $this->read_content();
		if ( ! empty( $assoc['new'] ) || ! empty( $assoc['update'] ) ) {
			$this->sync( $data, $assoc );
			return;
		}
		$this->check_ready( $is_forced );
		$this->prepare();

		if ( $is_forced ) {
			acme_import_cleanup();
		}
		acme_import_languages( $data['languages'] );
		acme_import_permalinks();
		$media    = acme_import_media( (array) ( $data['media'] ?? array() ) );
		$term_ids = acme_import_topics( (array) ( $data['topics'] ?? array() ) );
		$post_ids = acme_import_posts( $data['posts'], $term_ids );
		acme_import_resolve_content( $post_ids, $media );
		acme_import_options( $data, $post_ids );
		acme_import_cf7_forms();
		acme_import_menus( (array) ( $data['menus'] ?? array() ), $post_ids );
		if ( function_exists( 'acme_seed_string_translations' ) ) {
			acme_seed_string_translations();
		}

		$this->finish( (int) ( $data['version'] ?? 1 ) );
		update_option( 'acme_import_keys', array_keys( $post_ids ), false ); // для --new: что уже создавалось
		$post_count = array_sum( array_map( 'count', $post_ids ) );
		WP_CLI::success( 'Готово: записей ' . $post_count . ', файлов ' . count( $media ) . '.' );
	}

	private function read_content() {
		$file = ACME_CORE_DIR . '/content/content.json';
		// phpcs:ignore WordPress.WP.AlternativeFunctions -- локальный файл плагина, WP_Filesystem не нужен
		$data = json_decode( (string) file_get_contents( $file ), true );
		if ( ! $data ) {
			WP_CLI::error( 'Не удалось прочитать ' . $file );
		}
		return $data;
	}

	/** Отказ до любых изменений: без Polylang переводы не связать, повторный импорт задвоил бы записи. */
	private function check_ready( $is_forced ) {
		if ( count( ACME_LANGS ) > 1 && ! function_exists( 'pll_set_post_language' ) ) {
			WP_CLI::error( 'Языков больше одного: нужен активный плагин Polylang.' );
		}
		if ( get_option( 'acme_imported' ) && ! $is_forced ) {
			WP_CLI::error( 'Контент уже импортирован. Чтобы перезаписать, запустите с --force.' );
		}
	}

	private function prepare() {
		// Автор записей и право на «сырой» HTML: в WP-CLI текущего пользователя нет.
		$admins = get_users(
			array(
				'role'   => 'administrator',
				'number' => 1,
			)
		);
		if ( $admins ) {
			wp_set_current_user( $admins[0]->ID );
		}
		kses_remove_filters(); // иначе из разметки блоков вырежутся атрибуты
		wp_defer_term_counting( true );
	}

	private function finish( $content_version ) {
		wp_defer_term_counting( false );
		delete_option( 'rewrite_rules' ); // пересоберутся при следующем запросе, уже с правилами языков Polylang
		update_option( 'acme_imported', gmdate( 'c' ) );
		update_option( 'acme_content_version', $content_version );
	}

	/** --new и --update на работающем сайте: остальные записи и правки владельца не трогаются. */
	private function sync( array $data, array $assoc ) {
		if ( ! get_option( 'acme_imported' ) ) {
			WP_CLI::error( 'Контент ещё не импортирован: сначала wp acme import.' );
		}
		$this->prepare();
		$types    = array_values( array_unique( array_column( $data['posts'], 'type' ) ) );
		$by_key   = array_column( $data['posts'], null, 'key' );
		$is_dry   = ! empty( $assoc['dry-run'] );
		$existing = acme_import_existing_posts( $types );
		if ( empty( $assoc['update'] ) ) {
			$touched = $this->add_new( $by_key, $existing, $is_dry );
		} else {
			$keys    = acme_import_update_keys( $assoc['update'], array_keys( $by_key ) );
			$touched = $this->update_existing( $by_key, $existing, $keys, $is_dry );
		}
		wp_defer_term_counting( false );
		if ( $is_dry || ! $touched ) {
			WP_CLI::success( $is_dry ? 'Ничего не изменено (--dry-run).' : 'Изменений нет.' );
			return;
		}
		// Метки {{url:…}} в новых текстах: карта записей — уже с новыми.
		$post_ids = acme_import_existing_posts( $types );
		$media    = acme_import_existing_media( (array) ( $data['media'] ?? array() ) );
		foreach ( $touched as $post_id => $lang ) {
			acme_import_resolve_post( $post_id, $lang, $post_ids, $media );
		}
		WP_CLI::success(
			empty( $assoc['update'] )
				? 'Создано записей: ' . count( $touched ) . '.'
				: 'Записей изменено: ' . count( $touched ) . '. Прежний текст — в ревизиях.'
		);
	}

	/** Создаёт записи, которых нет на сайте и которые импорт ещё не создавал. Возвращает [ID => язык]. */
	private function add_new( array $by_key, array $existing, $is_dry ) {
		$created = (array) get_option( 'acme_import_keys', array_keys( $existing ) );
		$keys    = acme_import_new_keys( array_keys( $by_key ), array_keys( $existing ), $created );
		$touched = array();
		foreach ( $keys as $key ) {
			WP_CLI::log( ( $is_dry ? 'Будет создано: ' : 'Создано: ' ) . $key );
			if ( $is_dry ) {
				continue;
			}
			$post_ids = acme_import_posts( array( $by_key[ $key ] ), acme_import_existing_topics() );
			foreach ( $post_ids[ $key ] as $lang => $post_id ) {
				$touched[ $post_id ] = $lang;
			}
		}
		if ( ! $is_dry && $keys ) {
			$all_created = array_values( array_unique( array_merge( $created, $keys ) ) );
			update_option( 'acme_import_keys', $all_created, false );
		}
		return $touched;
	}

	/** Переписывает текст записей с ключами $keys на всех языках, которые есть на сайте. Возвращает [ID => язык]. */
	private function update_existing( array $by_key, array $existing, array $keys, $is_dry ) {
		$touched = array();
		foreach ( $keys as $key ) {
			foreach ( $by_key[ $key ]['langs'] as $lang => $version ) {
				$post_id = $existing[ $key ][ $lang ] ?? 0;
				if ( ! $post_id || 'trash' === get_post_status( $post_id ) ) {
					WP_CLI::warning( "Нет на сайте: $key ($lang) — пропускаю." );
					continue;
				}
				WP_CLI::log( ( $is_dry ? 'Будет обновлено: ' : 'Обновлено: ' ) . "$key ($lang), ID $post_id" );
				if ( ! $is_dry ) {
					acme_import_update_post( $post_id, $version );
					$touched[ $post_id ] = $lang;
				}
			}
		}
		return $touched;
	}
}

WP_CLI::add_command( 'acme', 'Acme_Import_Command' );
