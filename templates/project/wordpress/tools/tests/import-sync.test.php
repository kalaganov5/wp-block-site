<?php
/**
 * Импорт на работающем сайте (acme-core/inc/import/sync.php): какие записи --new создаёт заново.
 */

require_once ACME_CORE_DIR . 'inc/import/sync.php';

test(
	'новая страница из content.json создаётся',
	function () {
		expect_equal( array( 'pricing' ), acme_import_new_keys( array( 'home', 'pricing' ), array( 'home' ), array( 'home' ) ) );
	}
);

test(
	'страницу, которую владелец удалил, импорт не возвращает',
	function () {
		expect_equal( array(), acme_import_new_keys( array( 'home', 'promo' ), array( 'home' ), array( 'home', 'promo' ) ) );
	}
);

test(
	'страница, которая уже есть на сайте, не создаётся второй раз',
	function () {
		expect_equal( array(), acme_import_new_keys( array( 'home' ), array( 'home' ), array() ) );
	}
);
