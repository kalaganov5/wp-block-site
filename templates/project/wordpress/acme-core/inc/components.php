<?php
/**
 * Страница компонентов (/components/) — только для локального сайта разработчика: каждый блок темы в трёх
 * состояниях (пусто, с данными, длинный текст) и core-блоки со стилями дизайн-системы. На ней проверяют
 * вёрстку на 360 и 1280, токены и валидность блоков в редакторе, не открывая десяток страниц сайта.
 *
 * Страницу создаёт и обновляет команда wp acme components (inc/components-cli.php). Здесь — правила, которые
 * нужны и вне WP-CLI: где страница разрешена, как она помечена, ссылка в админ-панели и состояния блоков.
 * Закрыта от поиска тем же правилом, что и остальные закрытые записи (acme_seo_is_closed() в inc/seo/closed.php).
 */

defined( 'ABSPATH' ) || exit;

const ACME_COMPONENTS_SLUG = 'components';
const ACME_COMPONENTS_META = 'acme_components_page';

add_action( 'admin_bar_menu', 'acme_components_admin_bar', 100 );

/**
 * Разрешена ли страница компонентов в среде (WP_ENVIRONMENT_TYPE). Только local и development:
 * контент правится в админке боевого сайта, на тестовый и боевой служебная страница попасть не должна.
 */
function acme_components_allowed( $environment ) {
	return in_array( $environment, array( 'local', 'development' ), true );
}

/** Запись — страница компонентов (по мете, а не по слагу: слаг владелец может занять своей страницей). */
function acme_is_components_page( $post_id ) {
	return (bool) get_post_meta( (int) $post_id, ACME_COMPONENTS_META, true );
}

/** ID страницы компонентов или 0. */
function acme_components_page_id() {
	$ids = get_posts(
		array(
			'post_type'   => 'page',
			'post_status' => 'any',
			'meta_key'    => ACME_COMPONENTS_META, // phpcs:ignore WordPress.DB.SlowDBQuery -- одна служебная мета
			'fields'      => 'ids',
			'numberposts' => 1,
			'lang'        => '',
		)
	);
	return $ids ? (int) $ids[0] : 0;
}

/** Ссылка «Компоненты» в админ-панели — только локально, чтобы страницу не искали по адресу. */
function acme_components_admin_bar( $admin_bar ) {
	if ( ! acme_components_allowed( wp_get_environment_type() ) || ! current_user_can( 'edit_pages' ) ) {
		return;
	}
	$page_id = acme_components_page_id();
	if ( ! $page_id ) {
		return;
	}
	$admin_bar->add_node(
		array(
			'id'    => 'acme-components',
			'title' => 'Компоненты',
			'href'  => get_permalink( $page_id ),
		)
	);
}

/**
 * Состояния блока для страницы: подпись => атрибуты. Без образца (example в block.json) — одно состояние:
 * блоку нечего показать, кроме того, что он берёт сам (крошки, карточка записи).
 */
function acme_components_states( array $example ) {
	if ( ! $example ) {
		return array( 'Как есть' => array() );
	}
	return array(
		'Пусто — на сайте ничего (или запасные подписи)' => array(),
		'С данными (образец из block.json)'              => $example,
		'Длинный текст и много элементов'                => acme_components_long_value( $example ),
	);
}

/**
 * «Длинная» версия значения образца — проверка переносов и сетки: текст с пробелами повторяется 4 раза,
 * список дополняется повторами до 7 элементов. Слова без пробелов (адреса, ключи) и числа не меняются.
 */
function acme_components_long_value( $value ) {
	if ( is_string( $value ) ) {
		return false !== strpos( trim( $value ), ' ' ) ? implode( ' ', array_fill( 0, 4, $value ) ) : $value;
	}
	if ( ! is_array( $value ) ) {
		return $value;
	}
	$long = array_map( 'acme_components_long_value', $value );
	if ( ! array_is_list( $long ) || ! $long ) {
		return $long;
	}
	$items = array();
	for ( $index = 0; $index < max( 7, count( $long ) ); $index++ ) {
		$items[] = $long[ $index % count( $long ) ];
	}
	return $items;
}
