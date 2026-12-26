<?php

declare(strict_types=1);
// SPDX-FileCopyrightText: 2026 O-mega Enterprise, Inc.
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Yap\Controller;

use OCA\Yap\AppInfo\Application;
use OCA\Yap\Service\ModelService;
use OCP\App\IAppManager;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\ContentSecurityPolicy;
use OCP\AppFramework\Http\NotFoundResponse;
use OCP\AppFramework\Http\Response;
use OCP\AppFramework\Http\StreamResponse;
use OCP\IRequest;

/**
 * The speech engine's code and the model files, for the person's browser.
 *
 * The code goes through PHP under names without an ending: web servers differ in the type they give .mjs and .wasm
 * files, and a worker of an isolated page needs a header of its own.
 */
class EngineController extends Controller {
	private const CODE = [
		'worker' => ['js/engine/worker.js', 'text/javascript'],
		'library' => ['js/engine/transformers.js', 'text/javascript'],
		'graphics' => ['js/engine/ort-graphics.js', 'text/javascript'],
		'graphics-binary' => ['js/engine/ort-graphics.bin', 'application/wasm'],
		'processor' => ['js/engine/ort-processor.js', 'text/javascript'],
		'processor-binary' => ['js/engine/ort-processor.bin', 'application/wasm'],
		'microphone' => ['js/engine/microphone.js', 'text/javascript'],
	];

	public function __construct(
		IRequest $request,
		private IAppManager $apps,
		private ModelService $models,
	) {
		parent::__construct(Application::ID, $request);
	}

	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[FrontpageRoute(verb: 'GET', url: '/engine/{version}/{name}')]
	public function code(string $version, string $name): Response {
		[$file, $type] = self::CODE[$name] ?? [null, null];
		$path = $file === null ? '' : $this->apps->getAppPath(Application::ID) . '/' . $file;
		if ($path === '' || !is_file($path)) {
			return new NotFoundResponse();
		}
		return $this->kept(new StreamResponse($path), $type, (int)filesize($path));
	}

	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[FrontpageRoute(verb: 'GET', url: '/model/{model}/{path}', requirements: ['path' => '.+'])]
	public function model(string $model, string $path): Response {
		$file = $this->models->file($model, $path);
		if ($file === null) {
			return new NotFoundResponse();
		}
		$response = $this->models->respond($model, $path);
		return $this->kept($response, 'application/octet-stream', $file['size']);
	}

	/** These files never change under their address, so a browser keeps them. */
	private function kept(Response $response, string $type, int $size): Response {
		$csp = new ContentSecurityPolicy();
		$csp->allowEvalWasm();
		$csp->addAllowedScriptDomain('blob:');
		$csp->addAllowedWorkerSrcDomain("'self'");
		$csp->addAllowedWorkerSrcDomain('blob:');
		$response->setContentSecurityPolicy($csp);
		$response->setStatus(Http::STATUS_OK);
		$response->addHeader('Content-Type', $type);
		$response->addHeader('Content-Length', (string)$size);
		$response->addHeader('Cross-Origin-Embedder-Policy', 'require-corp');
		$response->addHeader('Cross-Origin-Resource-Policy', 'same-origin');
		$response->cacheFor(365 * 24 * 3600, false, true);
		return $response;
	}
}
