<?php
/**
 * wp acme components [--delete] — создаёт или обновляет страницу «Компоненты» (/components/) на локальном
 * сайте. Запускается из wordpress/local/setup.sh после каждой установки и вручную после правки блока.
 *
 * Блоки темы берутся из реестра (acme/*, кроме шапки и подвала с "inserter": false — они и так на странице),
 * образцы данных — из "example" в block.json (тот же образец редактор показывает в превью вставки).
 * Core-блоки со стилями дизайн-системы — готовая разметка components-core.html.
 * Повторный запуск переписывает ту же страницу; на test и production команда отказывается.
 */

defined( 'ABSPATH' ) || exit;

/**
 * Создаёт или обновляет страницу компонентов.
 *
 * ## OPTIONS
 *
 * [--delete]
 * : Удалить страницу (минуя корзину).
 *
 * @param array $args  Позиционные аргументы.
 * @param array $assoc Флаги.
 */
function acme_components_cli_command( $args, $assoc ) {
	$environment = wp_get_environment_type();
	if ( ! acme_components_allowed( $environment ) ) {
		WP_CLI::error( "Страница компонентов — только для local и development, а здесь $environment." );
	}
	$page_id = acme_components_page_id();
	if ( ! empty( $assoc['delete'] ) ) {
		if ( $page_id ) {
			wp_delete_post( $page_id, true );
		}
		WP_CLI::success( $page_id ? "Страница компонентов удалена (ID $page_id)." : 'Страницы компонентов нет.' );
		return;
	}
	$page_id = acme_components_save_page( $page_id, acme_components_content() );
	WP_CLI::success( 'Страница компонентов: ' . get_permalink( $page_id ) . " (ID $page_id)." );
}

/** Записывает страницу (новую или существующую) и возвращает её ID. */
function acme_components_save_page( $page_id, $content ) {
	// Автор страницы и право на разметку блоков без фильтра: в WP-CLI текущего пользователя нет.
	$admins = get_users(
		array(
			'role'   => 'administrator',
			'number' => 1,
		)
	);
	if ( $admins ) {
		wp_set_current_user( $admins[0]->ID );
	}
	kses_remove_filters();
	$page_id = wp_insert_post(
		array(
			'ID'           => $page_id,
			'post_type'    => 'page',
			'post_status'  => 'publish',
			'post_title'   => 'Компоненты',
			'post_name'    => ACME_COMPONENTS_SLUG,
			'post_content' => $content,
			'meta_input'   => array( ACME_COMPONENTS_META => 1 ),
		),
		true
	);
	if ( is_wp_error( $page_id ) ) {
		WP_CLI::error( $page_id->get_error_message() );
	}
	if ( function_exists( 'pll_set_post_language' ) ) {
		pll_set_post_language( $page_id, acme_main_lang() );
	}
	return $page_id;
}

/** Разметка страницы: вводный абзац, блоки темы по состояниям, core-блоки. */
function acme_components_content() {
	$parts = array(
		acme_components_section(
			acme_components_heading( 'Блоки темы', 2 )
			. acme_components_paragraph(
				'Служебная страница локального сайта: команда wp acme components пересобирает её из block.json.'
				. ' Пустой блок на сайте ничего не выводит — под подписью «Пусто» должно быть пусто.'
			)
		),
	);
	foreach ( WP_Block_Type_Registry::get_instance()->get_all_registered() as $block_type ) {
		$is_inserter = $block_type->supports['inserter'] ?? true;
		if ( 0 === strpos( $block_type->name, 'acme/' ) && false !== $is_inserter ) {
			$parts[] = acme_components_block_sections( $block_type );
		}
	}
	$core_file = ACME_CORE_DIR . '/inc/components-core.html';
	// phpcs:ignore WordPress.WP.AlternativeFunctions -- локальный файл плагина, WP_Filesystem не нужен
	$parts[] = trim( (string) file_get_contents( $core_file ) );
	return implode( "\n\n", $parts );
}

/** Блок темы: заголовок с описанием и по секции на каждое состояние. */
function acme_components_block_sections( WP_Block_Type $block_type ) {
	$intro    = acme_components_heading( $block_type->title . ' · ' . $block_type->name, 2 )
		. acme_components_paragraph( (string) $block_type->description );
	$sections = array( acme_components_section( $intro, 'is-sunken' ) );
	$example  = (array) ( $block_type->example['attributes'] ?? array() );
	foreach ( acme_components_states( $example ) as $label => $attrs ) {
		$markup = get_comment_delimited_block_content( $block_type->name, $attrs, '' );
		// Блок записи (карточка) показывает данные записи из контекста — ставим его в цикл последних записей.
		if ( in_array( 'postId', (array) $block_type->uses_context, true ) ) {
			$markup = acme_components_query_loop( $markup );
		}
		$sections[] = acme_components_section( acme_components_heading( $label, 3 ) . $markup );
	}
	return implode( "\n\n", $sections );
}

/** Цикл последних трёх записей вокруг блока: та же разметка, что в шаблоне index.html. */
function acme_components_query_loop( $inner ) {
	$template = get_comment_delimited_block_content(
		'core/post-template',
		array( 'className' => 'acme-cards' ),
		$inner
	);
	$query    = array(
		'queryId' => 9,
		'query'   => array(
			'perPage'  => 3,
			'postType' => 'post',
			'inherit'  => false,
		),
	);
	$html     = '<div class="wp-block-query">' . $template . '</div>';
	return get_comment_delimited_block_content( 'core/query', $query, $html );
}

/** Секция страницы — та же оболочка section.acme-section > div.acme-wrap, что у контента (build-content.js). */
function acme_components_section( $inner, $modifier = '' ) {
	$section_class = trim( 'acme-section ' . $modifier );
	$wrap          = get_comment_delimited_block_content(
		'core/group',
		array( 'className' => 'acme-wrap' ),
		'<div class="wp-block-group acme-wrap">' . $inner . '</div>'
	);
	return get_comment_delimited_block_content(
		'core/group',
		array(
			'tagName'   => 'section',
			'className' => $section_class,
		),
		'<section class="wp-block-group ' . esc_attr( $section_class ) . '">' . $wrap . '</section>'
	);
}

function acme_components_heading( $text, $level ) {
	$attrs = 2 === $level ? array() : array( 'level' => $level ); // уровень 2 редактор в атрибуты не пишет
	$html  = "<h$level class=\"wp-block-heading\">" . esc_html( $text ) . "</h$level>";
	return get_comment_delimited_block_content( 'core/heading', $attrs, $html );
}

function acme_components_paragraph( $text ) {
	return get_comment_delimited_block_content( 'core/paragraph', array(), '<p>' . esc_html( $text ) . '</p>' );
}

WP_CLI::add_command( 'acme components', 'acme_components_cli_command' );
