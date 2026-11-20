<?php
/**
 * Импорт на работающем сайте (после запуска источник текстов — админка, поэтому --force на боевом нельзя):
 *   --new     создаёт записи, которые появились в content.json после запуска (новая услуга, новая страница);
 *   --update  переписывает текст выбранных записей из content.json (новый макет страницы).
 * Остальные записи и правки владельца не трогаются.
 *
 * Опция acme_import_keys — ключи всех записей, которые импорт когда-либо создавал. Если запись из этого
 * списка пропала с сайта, её удалил владелец: --new её не возвращает.
 */

defined( 'ABSPATH' ) || exit;

/** Карта записей сайта: [ключ][язык] => ID (по мете acme_key, со всеми статусами, кроме удалённых навсегда). */
function acme_import_existing_posts( array $post_types ) {
	$post_ids = get_posts(
		array(
			'post_type'      => $post_types,
			'post_status'    => array( 'publish', 'future', 'draft', 'pending', 'private', 'trash' ),
			'posts_per_page' => -1,
			'fields'         => 'ids',
			'meta_key'       => 'acme_key', // phpcs:ignore WordPress.DB.SlowDBQuery -- разовая команда WP-CLI
			'lang'           => '',
		)
	);
	$map = array();
	foreach ( $post_ids as $post_id ) {
		$lang = function_exists( 'pll_get_post_language' ) ? pll_get_post_language( $post_id ) : '';
		$key  = get_post_meta( $post_id, 'acme_key', true );

		$map[ $key ][ $lang ? $lang : acme_main_lang() ] = (int) $post_id;
	}
	return $map;
}

/** Карта разделов сайта: [ключ][язык] => ID термина — для разделов новых записей. */
function acme_import_existing_topics() {
	$terms = get_terms(
		array(
			'taxonomy'   => 'acme_topic',
			'hide_empty' => false,
			'lang'       => '',
		)
	);
	$map = array();
	foreach ( is_array( $terms ) ? $terms : array() as $term ) {
		$lang = function_exists( 'pll_get_term_language' ) ? pll_get_term_language( $term->term_id ) : '';
		$key  = get_term_meta( $term->term_id, 'acme_key', true );

		$map[ $key ][ $lang ? $lang : acme_main_lang() ] = $term->term_id;
	}
	return $map;
}

/** Загруженные файлы: ключ => [ id, url, sentinel ] — чтобы подставить метки в новый текст. */
function acme_import_existing_media( array $files ) {
	$media = array();
	foreach ( $files as $file ) {
		$found = get_posts(
			array(
				'post_type'      => 'attachment',
				'post_status'    => 'inherit',
				'posts_per_page' => 1,
				'fields'         => 'ids',
				'meta_key'       => 'acme_key', // phpcs:ignore WordPress.DB.SlowDBQuery -- разовая команда WP-CLI
				'meta_value'     => $file['key'], // phpcs:ignore WordPress.DB.SlowDBQuery
			)
		);
		if ( $found ) {
			$media[ $file['key'] ] = array(
				'id'       => (int) $found[0],
				'url'      => wp_get_attachment_url( $found[0] ),
				'sentinel' => (int) $file['sentinel'],
			);
		}
	}
	return $media;
}

/**
 * Какие записи создать в --new: есть в content.json, нет на сайте и импорт их ещё не создавал
 * (иначе вернулась бы запись, которую владелец удалил).
 */
function acme_import_new_keys( array $content_keys, array $site_keys, array $created_keys ) {
	return array_values( array_diff( $content_keys, $site_keys, $created_keys ) );
}

/** Ключи из --update=a,b: без пробелов и пустых; неизвестный ключ — ошибка до любых изменений. */
function acme_import_update_keys( $option, array $content_keys ) {
	$keys    = array_values( array_filter( array_map( 'trim', explode( ',', (string) $option ) ), 'strlen' ) );
	$unknown = array_diff( $keys, $content_keys );
	if ( $unknown ) {
		WP_CLI::error( 'В content.json нет ключей: ' . implode( ', ', $unknown ) );
	}
	return $keys;
}

/**
 * Переписывает запись на одном языке из content.json: заголовок, текст, отрывок, поля, SEO.
 * Адрес (слаг), статус, дата и разделы остаются: на запись могут вести ссылки, её могли отложить.
 * Прежний текст сохраняется в ревизиях WordPress — откат из редактора.
 */
function acme_import_update_post( $post_id, array $version ) {
	$result = wp_update_post(
		array(
			'ID'           => $post_id,
			'post_title'   => wp_slash( $version['title'] ),
			'post_content' => wp_slash( $version['content'] ?? '' ),
			'post_excerpt' => wp_slash( $version['excerpt'] ?? '' ),
		),
		true
	);
	if ( is_wp_error( $result ) ) {
		WP_CLI::error( "ID $post_id: " . $result->get_error_message() );
	}
	acme_import_post_meta( $post_id, (array) ( $version['meta'] ?? array() ) );
	acme_import_post_meta( $post_id, acme_import_seo_meta( $version ) );
}
