<?php

declare(strict_types=1);
// SPDX-FileCopyrightText: 2026 O-mega Enterprise, Inc.
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Yap\Service;

use OCA\Yap\Http\ModelResponse;
use OCP\AppFramework\Http\Response;
use OCP\AppFramework\Http\StreamResponse;
use OCP\Files\IAppData;
use OCP\Files\NotFoundException;
use OCP\Files\SimpleFS\ISimpleFile;
use OCP\Files\SimpleFS\ISimpleFolder;
use OCP\Http\Client\IClientService;
use OCP\ITempManager;
use Psr\Log\LoggerInterface;

/**
 * The speech models' files. The server fetches each one once from Hugging Face, checks its size and SHA-256 against
 * resources/models.json, and keeps it in the app's data. A browser never contacts Hugging Face itself.
 */
class ModelService {
	/** @var array<string, array{repo: string, revision: string, files: array<string, array{size: int, sha256: string}>}>|null */
	private ?array $models = null;

	public function __construct(
		private IAppData $data,
		private IClientService $clients,
		private ITempManager $temp,
		private LoggerInterface $logger,
	) {
	}

	/** @return array<string, array{repo: string, revision: string, files: array<string, array{size: int, sha256: string}>}> */
	public function models(): array {
		return $this->models ??= json_decode((string)file_get_contents(__DIR__ . '/../../resources/models.json'), true, 8, JSON_THROW_ON_ERROR);
	}

	/** @return array{size: int, sha256: string}|null null for anything that is not one of the models' own files */
	public function file(string $model, string $path): ?array {
		return $this->models()[$model]['files'][$path] ?? null;
	}

	/** The file for a browser: from the app's data, or straight from Hugging Face while it is being kept for the next one. */
	public function respond(string $model, string $path): Response {
		$kept = $this->kept($model, $path);
		if ($kept !== null) {
			$handle = $kept->read();
			if (is_resource($handle)) {
				@set_time_limit(0);
				return new StreamResponse($handle);
			}
		}
		return new ModelResponse($this, $model, $path);
	}

	public function kept(string $model, string $path): ?ISimpleFile {
		try {
			$file = $this->folder($model)->getFile($this->name($path));
			return $file->getSize() === $this->models()[$model]['files'][$path]['size'] ? $file : null;
		} catch (NotFoundException) {
			return null;
		}
	}

	/**
	 * Fetches one file, hands every piece to `$piece` as it arrives, and keeps the file once it is whole and is the one
	 * we expect.
	 *
	 * @param callable(string): void $piece
	 */
	public function fetch(string $model, string $path, callable $piece): bool {
		['repo' => $repo, 'revision' => $revision, 'files' => $files] = $this->models()[$model];
		['size' => $size, 'sha256' => $sha256] = $files[$path];
		$temporary = $this->temp->getTemporaryFile('.yap');
		$copy = $temporary === false ? false : fopen($temporary, 'w+b');
		$hash = hash_init('sha256');
		$length = 0;
		try {
			$body = $this->clients->newClient()->get("https://huggingface.co/$repo/resolve/$revision/$path", [
				'stream' => true, 'timeout' => 0, 'connect_timeout' => 20, 'read_timeout' => 60,
				'headers' => ['User-Agent' => 'Yap for Nextcloud', 'Accept-Encoding' => 'identity'],
			])->getBody();
			if (!is_resource($body)) {
				throw new \RuntimeException('No answer from huggingface.co');
			}
			while (!feof($body)) {
				$bytes = fread($body, 1 << 18);
				if ($bytes === false) {
					break;
				}
				if ($bytes === '') {
					if (stream_get_meta_data($body)['timed_out'] ?? false) {
						break;
					}
					continue;
				}
				$length += strlen($bytes);
				hash_update($hash, $bytes);
				if ($copy !== false && fwrite($copy, $bytes) !== strlen($bytes)) {
					fclose($copy);
					$copy = false; // no room for a copy: this browser still gets its file
				}
				$piece($bytes);
			}
			fclose($body);
		} catch (\Throwable $error) {
			$this->logger->error('The speech model file {path} could not be downloaded from huggingface.co: ' . $error->getMessage(), ['app' => 'yap', 'path' => $path, 'exception' => $error]);
			return false;
		}
		if ($length !== $size || !hash_equals($sha256, hash_final($hash))) {
			$this->logger->error('The speech model file {path} did not arrive whole ({length} of {size} bytes)', ['app' => 'yap', 'path' => $path, 'length' => $length, 'size' => $size]);
			return false;
		}
		if ($copy === false) {
			$this->logger->warning('The speech model file {path} could not be kept: no room for it in the temporary folder', ['app' => 'yap', 'path' => $path]);
			return true;
		}
		rewind($copy);
		$this->folder($model)->newFile($this->name($path), $copy);
		if (is_resource($copy)) {
			fclose($copy);
		}
		return true;
	}

	private function name(string $path): string {
		return str_replace('/', '-', $path);
	}

	private function folder(string $model): ISimpleFolder {
		try {
			return $this->data->getFolder($model);
		} catch (NotFoundException) {
			return $this->data->newFolder($model);
		}
	}
}
