import React from 'react';
import de from '../../locale/de.json' with { type: 'json' };
import en from '../../locale/en.json' with { type: 'json' };
import es from '../../locale/es.json' with { type: 'json' };
import fr from '../../locale/fr.json' with { type: 'json' };
import ja from '../../locale/ja.json' with { type: 'json' };
import pt from '../../locale/pt.json' with { type: 'json' };
import ru from '../../locale/ru.json' with { type: 'json' };
import zh from '../../locale/zh.json' with { type: 'json' };
import { flattenDictionary, type LocaleDictionary } from './locale.js';
import { ModelsHubSection } from './ModelsHubSection.js';
import { MODEL_HUB_CSS } from './styles.js';

export { RemoteCallError, rpc } from './rpc.js';

const NS = 'dsh-model-hub';
const SECTION_ID = 'models';

export const inject = [
  'connection',
  'locale',
  'slots',
  'remote',
  'remote.credentials',
  'remote.llm',
  'remote.settings',
];

export function apply(ctx: any) {
  ctx.effect(() => {
    const english = flattenDictionary(en);
    const withEnglishFallback = (dictionary: LocaleDictionary) =>
      ({ ...english, ...flattenDictionary(dictionary) });
    return ctx.locale.register(NS, {
      de: withEnglishFallback(de),
      en: english,
      es: withEnglishFallback(es),
      fr: withEnglishFallback(fr),
      ja: withEnglishFallback(ja),
      pt: withEnglishFallback(pt),
      ru: withEnglishFallback(ru),
      zh: withEnglishFallback(zh),
    });
  });
  const t = ctx.locale.bind(NS);

  ctx.effect(() => {
    const style = document.createElement('style');
    style.dataset.plugin = NS;
    style.textContent = MODEL_HUB_CSS;
    document.head.append(style);
    return () => style.remove();
  });

  ctx.effect(() =>
    ctx.slots.inject('settings.section', () =>
      ctx.slots.register(
        {
          name: 'settings.section',
          id: SECTION_ID,
          order: 10,
          label: () => t('settings.nav'),
          locale: NS,
          inject: () => ({ ctx, t }),
          children: {
            'settings.models.provider-card': { kind: 'keyed', scope: 'root' },
            'settings.models.footer': { kind: 'list', scope: 'root' },
          },
        },
        ModelsHubSection,
      ),
    ),
  );
}
