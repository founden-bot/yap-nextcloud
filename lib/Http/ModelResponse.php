<?php

declare(strict_types=1);
// SPDX-FileCopyrightText: 2026 O-mega Enterprise, Inc.
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Yap\Http;

use OCA\Yap\Service\ModelService;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\ICallbackResponse;
use OCP\AppFramework\Http\IOutput;
use OCP\AppFramework\Http\Response;

/**
 * A model file on its first way through the server: the browser reads it while it is kept.
 * @template-extends Response<int, array<string, mixed>>
 */
class ModelResponse extends Response implements ICallbackResponse {
	public function __construct(
		private ModelService $models,
		private string $model,
		private string $path,
	) {
		parent::__construct(Http::STATUS_OK);
	}

	public function callback(IOutput $output): void {
		// Someone who closes the page does not stop the download: the next one finds the file here.
		ignore_user_abort(true);
		@set_time_limit(0);
		while (ob_get_level() > 0) {
			ob_end_clean();
		}
		$this->models->fetch($this->model, $this->path, static function (string $bytes) use ($output): void {
			if (connection_aborted() === 0) {
				$output->setOutput($bytes);
				flush();
			}
		});
	}
}
