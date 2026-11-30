/**
 * The listing's tabs (shadcn Tabs on Radix). Every panel is server rendered and force mounted,
 * so all the content is in the HTML for search engines and agents, and without script every panel
 * simply shows; with script (html.js) the inactive ones are hidden. The active tab follows the URL hash (#details, #products,
 * #changelog, #experience), so the top bar's links and shared links open the right tab.
 */
import * as React from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const TABS = [
  { value: 'details', label: 'Details' },
  { value: 'products', label: 'Products' },
  { value: 'changelog', label: 'Changelog' },
  { value: 'experience', label: 'Experience' },
] as const;
type TabValue = (typeof TABS)[number]['value'];
const isTab = (v: string): v is TabValue => TABS.some((t) => t.value === v);

interface Props {
  details?: React.ReactNode;
  products?: React.ReactNode;
  changelog?: React.ReactNode;
  experience?: React.ReactNode;
}

export default function ProfileTabs(props: Props) {
  const [tab, setTab] = React.useState<TabValue>('details');
  const root = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const fromHash = (scroll: boolean) => {
      const h = location.hash.slice(1);
      if (!isTab(h)) return;
      setTab(h);
      if (scroll) root.current?.scrollIntoView({ block: 'start' });
    };
    fromHash(true);
    const onHash = () => fromHash(true);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const choose = (v: string) => {
    if (!isTab(v)) return;
    setTab(v);
    history.replaceState(null, '', v === 'details' ? location.pathname : `#${v}`);
  };

  return (
    <div ref={root} className="scroll-mt-20">
      <Tabs value={tab} onValueChange={choose} className="gap-0">
        {/* The rule is an inset shadow in a 1px bottom padding, not a border: overflow-x-auto clips
            to the padding box, so a border would hide the active underline where it should cover
            the rule. The trigger's 1px transparent border is why the underline sits at -2px. */}
        <div className="-mx-5 overflow-x-auto px-5 pb-px shadow-[inset_0_-1px_0_var(--border)] md:mx-0 md:px-0">
          <TabsList variant="line" className="gap-6 rounded-none p-0 group-data-[orientation=horizontal]/tabs:h-auto" aria-label="Profile">
            {TABS.map((t) => (
              <TabsTrigger
                key={t.value}
                value={t.value}
                id={`tab-${t.value}`}
                className="h-12 flex-none rounded-none px-0 text-[0.9375rem] font-semibold text-muted-foreground group-data-[orientation=horizontal]/tabs:after:-bottom-[2px] group-data-[orientation=horizontal]/tabs:after:h-[3px] after:bg-primary data-[state=active]:text-foreground"
              >
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {TABS.map((t) => (
          <TabsContent
            key={t.value}
            value={t.value}
            forceMount
            className="pt-8 in-[.js]:data-[state=inactive]:hidden"
          >
            <div id={t.value} className="scroll-mt-24">{props[t.value]}</div>
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
