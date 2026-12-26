<?php
// SPDX-FileCopyrightText: 2026 O-mega Enterprise, Inc.
// SPDX-License-Identifier: AGPL-3.0-or-later
/** @var array $_ */
/** @var \OCP\IL10N $l */
$engine = \OCP\Server::get(\OCP\IURLGenerator::class)->linkToRoute('yap.engine.code', [
	'version' => \OCP\Server::get(\OCP\App\IAppManager::class)->getAppVersion('yap'), 'name' => 'worker',
]);
?>
<main id="yap" class="yap" data-engine="<?php p($engine); ?>"></main>
