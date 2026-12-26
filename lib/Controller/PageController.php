<?php

declare(strict_types=1);
// SPDX-FileCopyrightText: 2026 O-mega Enterprise, Inc.
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Yap\Controller;

use OCA\Yap\AppInfo\Application;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\ContentSecurityPolicy;
use OCP\AppFramework\Http\FeaturePolicy;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\IRequest;
use OCP\Util;

class PageController extends Controller {
	public function __construct(IRequest $request) {
		parent::__construct(Application::ID, $request);
	}

	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[FrontpageRoute(verb: 'GET', url: '/')]
	public function index(): TemplateResponse {
		Util::addScript(Application::ID, 'yap-main');
		Util::addStyle(Application::ID, 'main');
		$response = new TemplateResponse(Application::ID, 'main');

		// The speech model runs in this page: WebAssembly in workers of our own, and the person's own recording played back.
		$csp = new ContentSecurityPolicy();
		$csp->allowEvalWasm();
		$csp->addAllowedWorkerSrcDomain("'self'");
		$csp->addAllowedWorkerSrcDomain('blob:');
		$csp->addAllowedMediaDomain("'self'");
		$csp->addAllowedMediaDomain('blob:');
		$response->setContentSecurityPolicy($csp);

		$features = new FeaturePolicy();
		$features->addAllowedMicrophoneDomain("'self'");
		$response->setFeaturePolicy($features);

		// A page isolated from other sites may use several processor cores for one model.
		$response->addHeader('Cross-Origin-Opener-Policy', 'same-origin');
		$response->addHeader('Cross-Origin-Embedder-Policy', 'require-corp');
		return $response;
	}
}
