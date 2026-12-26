<?php

declare(strict_types=1);
// SPDX-FileCopyrightText: 2026 O-mega Enterprise, Inc.
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Yap\Service;

use OCA\Yap\AppInfo\Application;
use OCP\Config\IUserConfig;
use OCP\Http\Client\IClientService;
use OCP\Security\ISecureRandom;
use Psr\Log\LoggerInterface;

/**
 * Yap Pro, for the people who have it. Signing in is the same as in every Yap app: an email address, the code sent to
 * it, and this Nextcloud user is connected under a random credential made here (yapapp.cc stores only its hash). After
 * that the server asks yapapp.cc at most twice a day whether the plan runs, sending that credential and nothing else.
 */
class AccountService {
	private const SITE = 'https://yapapp.cc';
	private const DAY = 86400000;
	/** A paid plan keeps working this long without a connection, and never past the day it is paid until. */
	private const OFFLINE_DAYS = 7;

	public function __construct(
		private IUserConfig $config,
		private IClientService $clients,
		private ISecureRandom $random,
		private LoggerInterface $logger,
	) {
	}

	/** @return array{status: int, body: array<string, mixed>} */
	public function sendCode(string $email, string $language): array {
		return $this->post('/api/account/code', ['email' => $email, 'language' => $language]);
	}

	/** @return array{status: int, body: array<string, mixed>} */
	public function signIn(string $user, string $email, string $code, string $language): array {
		$token = $this->random->generate(64, 'abcdef0123456789');
		$answer = $this->post('/api/account/verify', [
			'email' => $email, 'code' => $code, 'language' => $language,
			'device' => ['challenge' => hash('sha256', $token), 'platform' => 'nextcloud'],
		]);
		if ($answer['status'] !== 200) {
			return $answer;
		}
		if ($this->lease($answer['body']['lease'] ?? null) === null) {
			return ['status' => 502, 'body' => ['reason' => 'offline']];
		}
		$this->config->setValueString($user, Application::ID, 'token', $token, false, IUserConfig::FLAG_SENSITIVE);
		$this->keep($user, $answer['body']);
		return ['status' => 200, 'body' => $this->state($user)];
	}

	/**
	 * What this person may do. Asks yapapp.cc when the day's check is due, or at once after they paid.
	 * @return array{email: string, pro: bool, until: int|null}
	 */
	public function state(string $user, bool $now = false): array {
		$token = $this->config->getValueString($user, Application::ID, 'token');
		if ($token === '') {
			return ['email' => '', 'pro' => false, 'until' => null];
		}
		$time = (int)(microtime(true) * 1000);
		if ($now || $time >= (int)$this->config->getValueString($user, Application::ID, 'check_again', '0')) {
			$answer = $this->post('/api/desktop/license', new \stdClass(), $token);
			if ($answer['status'] === 202) { // the account was deleted at yapapp.cc
				$this->signOut($user);
				return ['email' => '', 'pro' => false, 'until' => null];
			}
			if ($answer['status'] === 200) {
				$this->keep($user, $answer['body']);
			}
		}
		$lease = json_decode($this->config->getValueString($user, Application::ID, 'lease', '{}'), true) ?: [];
		$until = isset($lease['until']) && is_numeric($lease['until']) ? (int)$lease['until'] : null;
		$pro = ($lease['allowed'] ?? false) === true && ($time < ($lease['expiresAt'] ?? 0)
			|| ($until !== null && $time < min($until, ($lease['issuedAt'] ?? 0) + self::OFFLINE_DAYS * self::DAY)));
		return ['email' => (string)($lease['email'] ?? ''), 'pro' => $pro, 'until' => $until];
	}

	public function signOut(string $user): void {
		foreach (['token', 'lease', 'check_again'] as $key) {
			$this->config->deleteUserConfig($user, Application::ID, $key);
		}
	}

	/** @param array<string, mixed> $body */
	private function keep(string $user, array $body): void {
		$lease = $this->lease($body['lease'] ?? null);
		if ($lease === null) {
			return;
		}
		$lease['email'] ??= $body['email'] ?? '';
		$this->config->setValueString($user, Application::ID, 'lease', (string)json_encode($lease));
		$again = is_numeric($body['checkAgainAt'] ?? null) ? (int)$body['checkAgainAt'] : (int)(microtime(true) * 1000) + intdiv(self::DAY, 2);
		$this->config->setValueString($user, Application::ID, 'check_again', (string)$again);
	}

	/** What a lease says: its first part is JSON in base64url. @return array<string, mixed>|null */
	private function lease(mixed $lease): ?array {
		$said = is_string($lease) ? json_decode((string)base64_decode(strtr(explode('.', $lease)[0], '-_', '+/')), true) : null;
		return is_array($said) && ($said['kind'] ?? '') === 'lease' && is_bool($said['allowed'] ?? null) ? $said : null;
	}

	/** @return array{status: int, body: array<string, mixed>} */
	private function post(string $path, mixed $body, string $token = ''): array {
		try {
			$answer = $this->clients->newClient()->post(self::SITE . $path, [
				'json' => $body, 'timeout' => 20, 'connect_timeout' => 10, 'http_errors' => false,
				'headers' => ['User-Agent' => 'Yap for Nextcloud', 'Accept' => 'application/json'] + ($token === '' ? [] : ['Authorization' => 'Bearer ' . $token]),
			]);
			$said = json_decode((string)$answer->getBody(), true);
			return ['status' => $answer->getStatusCode(), 'body' => is_array($said) ? $said : []];
		} catch (\Throwable $error) {
			$this->logger->warning('yapapp.cc could not be reached: ' . $error->getMessage(), ['app' => Application::ID, 'exception' => $error]);
			return ['status' => 502, 'body' => ['reason' => 'offline']];
		}
	}
}
