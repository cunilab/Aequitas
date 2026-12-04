'use client';

import { useTheme } from 'next-themes';
import { useEffect, useId, useState } from 'react';

export function Mermaid({ chart }: { chart: string }) {
  const id = useId().replaceAll(/[^\w-]/g, '');
  const { resolvedTheme } = useTheme();
  const [svg, setSvg] = useState<string>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!resolvedTheme) return;
    let cancelled = false;

    async function render() {
      const { default: mermaid } = await import('mermaid');
      if (cancelled) return;
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: resolvedTheme === 'dark' ? 'dark' : 'default',
        flowchart: { htmlLabels: false },
      });
      const result = await mermaid.render(`mermaid-${id}-${resolvedTheme}`, chart);
      if (!cancelled) setSvg(result.svg);
    }

    render().catch((error: unknown) => {
      if (cancelled) return;
      console.error('Mermaid could not render the diagram', error);
      setFailed(true);
    });
    return () => { cancelled = true; };
  }, [chart, id, resolvedTheme]);

  if (failed) return <pre>{chart}</pre>;
  return <div className="my-6 overflow-x-auto" dangerouslySetInnerHTML={{ __html: svg ?? '' }} />;
}
