<?php

declare(strict_types=1);
// SPDX-FileCopyrightText: 2026 O-mega Enterprise, Inc.
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Yap\Listener;

use OCA\Files\Event\LoadAdditionalScriptsEvent;
use OCA\Yap\AppInfo\Application;
use OCP\EventDispatcher\Event;
use OCP\EventDispatcher\IEventListener;
use OCP\Util;

/** Puts "Turn into text" in the menu of audio and video files. @template-implements IEventListener<Event> */
class FilesListener implements IEventListener {
	public function handle(Event $event): void {
		if ($event instanceof LoadAdditionalScriptsEvent) {
			Util::addInitScript(Application::ID, 'yap-files');
		}
	}
}
