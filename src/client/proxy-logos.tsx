import React, { useId, useMemo } from 'react';
import type { ProxyProviderId } from '../core/types.js';

import claudeCodeSvg from './assets/logos/claude-code.svg';
import codexSvg from './assets/logos/codex.svg';
import cursorSvg from './assets/logos/cursor.svg';
import kimiCodeSvg from './assets/logos/kimi-code.svg';
import kiroSvg from './assets/logos/kiro.svg';
import opencodeSvg from './assets/logos/opencode.svg';
import qoderSvg from './assets/logos/qoder.svg';
import qodercnSvg from './assets/logos/qodercn.svg';
import workbuddyIntlSvg from './assets/logos/workbuddy-intl.svg';
import workbuddySvg from './assets/logos/workbuddy.svg';
import zcodeSvg from './assets/logos/zcode.svg';

interface ParsedSvgAsset {
  readonly viewBox: string;
  readonly fill?: string;
  readonly fillRule?: 'nonzero' | 'evenodd' | 'inherit';
  readonly innerHtml: string;
  readonly hasIds: boolean;
}

function parseSvgAsset(raw: string): ParsedSvgAsset {
  const openTagMatch = raw.match(/<svg\b([^>]*)>/i);
  const attrs = openTagMatch?.[1] ?? '';
  const viewBox = attrs.match(/\bviewBox="([^"]+)"/i)?.[1] ?? '0 0 24 24';
  const fill = attrs.match(/\bfill="([^"]+)"/i)?.[1];
  const rawFillRule = attrs.match(/\bfill-rule="([^"]+)"/i)?.[1];
  const fillRule =
    rawFillRule === 'evenodd' || rawFillRule === 'nonzero' || rawFillRule === 'inherit'
      ? rawFillRule
      : undefined;

  const innerHtml = raw
    .replace(/^[\s\S]*?<svg\b[^>]*>/i, '')
    .replace(/<\/svg>\s*$/i, '')
    .replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, '')
    .trim();

  return {
    viewBox,
    fill,
    fillRule,
    innerHtml,
    hasIds: /\bid="[^"]+"/.test(innerHtml),
  };
}

function scopeSvgIds(innerHtml: string, prefix: string): string {
  return innerHtml
    .replace(/\bid="([^"]+)"/g, (_, id: string) => `id="${prefix}-${id}"`)
    .replace(/url\(#([^)]+)\)/g, (_, id: string) => `url(#${prefix}-${id})`)
    .replace(/\b((?:xlink:)?href)="#([^"]+)"/g, (_, attr: string, id: string) => `${attr}="#${prefix}-${id}"`);
}

const PROXY_LOGOS: Readonly<Record<ProxyProviderId, ParsedSvgAsset>> = {
  codex: parseSvgAsset(codexSvg),
  zcode: parseSvgAsset(zcodeSvg),
  qoder: parseSvgAsset(qoderSvg),
  qodercn: parseSvgAsset(qodercnSvg),
  workbuddy: parseSvgAsset(workbuddySvg),
  'workbuddy-intl': parseSvgAsset(workbuddyIntlSvg),
  'claude-code': parseSvgAsset(claudeCodeSvg),
  cursor: parseSvgAsset(cursorSvg),
  opencode: parseSvgAsset(opencodeSvg),
  kiro: parseSvgAsset(kiroSvg),
  'kimi-code': parseSvgAsset(kimiCodeSvg),
};

export interface ProxyLogoProps {
  readonly id: ProxyProviderId;
  readonly size?: number;
  readonly className?: string;
}

export function ProxyLogo({ id, size = 18, className }: ProxyLogoProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const asset = PROXY_LOGOS[id];
  const scopedHtml = useMemo(
    () => (asset.hasIds ? scopeSvgIds(asset.innerHtml, `dmh-${uid}`) : asset.innerHtml),
    [asset, uid],
  );

  return (
    <svg
      width={size}
      height={size}
      viewBox={asset.viewBox}
      fill={asset.fill}
      fillRule={asset.fillRule}
      className={['dmh-logo', className ?? ''].filter(Boolean).join(' ')}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: scopedHtml }}
    />
  );
}
