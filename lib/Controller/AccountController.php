<?php

declare(strict_types=1);
// SPDX-FileCopyrightText: 2026 O-mega Enterprise, Inc.
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Yap\Controller;

use OCA\Yap\AppInfo\Application;
use OCA\Yap\Service\AccountService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;
use OCP\L10N\IFactory;

/** A person's own Yap Pro. Nothing here is asked until they choose to sign in. */
class AccountController extends Controller {
	public function __construct(
		IRequest $request,
		private AccountService $account,
		private IFactory $languages,
		private ?string $userId,
	) {
		parent::__construct(Application::ID, $request);
	}

	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/account')]
	public function show(bool $now = false): JSONResponse {
		return new JSONResponse($this->account->state((string)$this->userId, $now));
	}

	#[NoAdminRequired]
	#[UserRateLimit(limit: 5, period: 3600)]
	#[FrontpageRoute(verb: 'POST', url: '/account/code')]
	public function code(string $email): JSONResponse {
		return $this->answer($this->account->sendCode(trim($email), $this->language()));
	}

	#[NoAdminRequired]
	#[UserRateLimit(limit: 20, period: 3600)]
	#[FrontpageRoute(verb: 'POST', url: '/account/sign-in')]
	public function signIn(string $email, string $code): JSONResponse {
		return $this->answer($this->account->signIn((string)$this->userId, trim($email), trim($code), $this->language()));
	}

	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'DELETE', url: '/account')]
	public function signOut(): JSONResponse {
		$this->account->signOut((string)$this->userId);
		return new JSONResponse([]);
	}

	private function language(): string {
		return substr($this->languages->findLanguage(Application::ID), 0, 2);
	}

	/** @param array{status: int, body: array<string, mixed>} $answer */
	private function answer(array $answer): JSONResponse {
		// Only what the page needs: never the lease or the credential.
		$body = array_intersect_key($answer['body'], array_flip(['email', 'pro', 'until', 'reason', 'error', 'left', 'sent']));
		return new JSONResponse($body, $answer['status']);
	}
}
