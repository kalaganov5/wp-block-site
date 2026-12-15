<?php
/**
 * Страница компонентов (acme-core/inc/components.php): где она разрешена и какие состояния блоков показывает.
 */

require_once ACME_CORE_DIR . 'inc/components.php';

test(
	'страница компонентов создаётся только на локальном сайте и сайте разработки',
	function () {
		expect_true( acme_components_allowed( 'local' ) );
		expect_true( acme_components_allowed( 'development' ) );
		expect_equal( false, acme_components_allowed( 'staging' ) );
		expect_equal( false, acme_components_allowed( 'production' ) );
	}
);

test(
	'блок без образца показан одним состоянием — «как есть»',
	function () {
		expect_equal( array( 'Как есть' => array() ), acme_components_states( array() ) );
	}
);

test(
	'блок с образцом показан пустым, с образцом и с длинным текстом',
	function () {
		$states = array_values( acme_components_states( array( 'title' => 'Заголовок блока' ) ) );
		expect_equal( array(), $states[0] );
		expect_equal( array( 'title' => 'Заголовок блока' ), $states[1] );
		expect_equal( 'Заголовок блока Заголовок блока Заголовок блока Заголовок блока', $states[2]['title'] );
	}
);

test(
	'в длинной версии список дополняется до 7 элементов, адреса и числа не меняются',
	function () {
		$item = array(
			'title' => 'Сайт',
			'url'   => '#',
			'post'  => 0,
		);
		$long = acme_components_long_value( array( 'items' => array( $item, $item ) ) );
		expect_equal( 7, count( $long['items'] ) );
		expect_equal( $item, $long['items'][6] );
	}
);
