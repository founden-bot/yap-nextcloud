<?php

declare(strict_types=1);
// SPDX-FileCopyrightText: 2026 O-mega Enterprise, Inc.
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Yap\Command;

use OCA\Yap\Service\ModelService;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;

class DownloadModel extends Command {
	public function __construct(
		private ModelService $models,
	) {
		parent::__construct();
	}

	protected function configure(): void {
		$this->setName('yap:download-model')->setDescription('Download the speech models now, so the first person does not wait for them');
	}

	protected function execute(InputInterface $input, OutputInterface $output): int {
		foreach ($this->models->models() as $model => ['files' => $files]) {
			foreach ($files as $path => ['size' => $size]) {
				$label = "$model/$path (" . max(1, (int)round($size / 1e6)) . ' MB)';
				if ($this->models->kept($model, $path) !== null) {
					$output->writeln("$label is here");
					continue;
				}
				if (!$this->models->fetch($model, $path, static function (): void {
				})) {
					$output->writeln("<error>$label could not be downloaded. The Nextcloud log says why.</error>");
					return Command::FAILURE;
				}
				$output->writeln("$label downloaded");
			}
		}
		return Command::SUCCESS;
	}
}
