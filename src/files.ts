// The Files app's menu entry on audio and video files. Opens Yap's page with that file.
import { FileType, Permission, registerFileAction, type INode } from '@nextcloud/files';
import { t } from '@nextcloud/l10n';
import { generateUrl } from '@nextcloud/router';
import icon from '../img/app-dark.svg';

const isRecording = (node: INode) => node.type === FileType.File && /^(audio|video)\//.test(node.mime ?? '') && (node.permissions & Permission.READ) !== 0;

registerFileAction({
  id: 'yap-text',
  displayName: () => t('yap', 'Turn into text'),
  iconSvgInline: () => icon,
  // Only where the file is the person's own to open: a public link has no Nextcloud account to work in.
  enabled: ({ nodes }) => nodes.length === 1 && isRecording(nodes[0]) && /^\/files\//.test(nodes[0].root ?? ''),
  exec: async ({ nodes }) => {
    window.location.assign(generateUrl('/apps/yap/') + '?file=' + encodeURIComponent(nodes[0].path));
    return null;
  },
  order: 25,
});
