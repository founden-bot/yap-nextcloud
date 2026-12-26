<?php

declare(strict_types=1);
// SPDX-FileCopyrightText: 2026 O-mega Enterprise, Inc.
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Yap\AppInfo;

use OCA\Files\Event\LoadAdditionalScriptsEvent;
use OCA\Yap\Listener\FilesListener;
use OCP\AppFramework\App;
use OCP\AppFramework\Bootstrap\IBootContext;
use OCP\AppFramework\Bootstrap\IBootstrap;
use OCP\AppFramework\Bootstrap\IRegistrationContext;

class Application extends App implements IBootstrap {
	public const ID = 'yap';

	public function __construct() {
		parent::__construct(self::ID);
	}

	public function register(IRegistrationContext $context): void {
		$context->registerEventListener(LoadAdditionalScriptsEvent::class, FilesListener::class);
	}

	public function boot(IBootContext $context): void {
	}
}
