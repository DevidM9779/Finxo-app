import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';

import { buildFlowGraph } from '@/engine/cashflow/buildFlowGraph';
import { taxYear2026 } from '@/engine/tax/taxYear2026';
import { ItemSheets } from '@/features/items/ItemSheets';
import { useItemsStore, type OpenSheet } from '@/features/items/itemsStore';
import { StaleBalances } from '@/features/items/StaleBalances';
import { AmountList } from '@/features/sankey/AmountList';
import { NodeSheet } from '@/features/sankey/NodeSheet';
import { SankeyDiagram } from '@/features/sankey/SankeyDiagram';
import { TAX_SETTINGS, useSankeyStore } from '@/features/sankey/sankeyStore';
import { TaxForm } from '@/features/sankey/TaxForm';
import { ChangeSheets } from '@/features/scenarios/ChangeSheets';
import { useScenarioStore, type OpenChangeForm } from '@/features/scenarios/scenarioStore';
import { formatCents } from '@/lib/format';
import { FILING_STATUS_NAMES } from '@/lib/itemNames';
import { bpsToPercentString } from '@/lib/percent';
import { useSavedMessage } from '@/lib/useSavedMessage';
import { useStoredProfile } from '@/lib/useStoredProfile';
import type { FlowGraph } from '@/schemas/flowGraph';
import type { FinancialProfile } from '@/schemas/profile';
import { Button } from '@/ui/button';
import { SavedMessage } from '@/ui/saved-message';
import { Sheet } from '@/ui/sheet';
import { UnreadableProfile } from '@/ui/unreadable-profile';

/** The home screen: the user's month as a Sankey diagram, read live from the device. */
export function SankeyScreen() {
  const stored = useStoredProfile();
  switch (stored.status) {
    case 'loading':
      return <p className="text-muted-foreground">Loading…</p>;
    case 'missing':
      return <Navigate to="/start" replace />;
    case 'invalid':
      return <UnreadableProfile />;
    case 'ready':
      return <Month profile={stored.profile} />;
  }
}

/** The FlowGraph, or `null` when an amount is too large for the engine (EC-8). */
function flowGraphOf(profile: FinancialProfile): FlowGraph | null {
  try {
    return buildFlowGraph(profile, taxYear2026);
  } catch (error) {
    if (error instanceof RangeError) {
      return null;
    }
    throw error;
  }
}

function Month({ profile }: { profile: FinancialProfile }) {
  const graph = useMemo(() => flowGraphOf(profile), [profile]);
  const headingRef = useRef<HTMLHeadingElement>(null);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h2 ref={headingRef} tabIndex={-1} className="text-xl font-semibold outline-none">
          Your money each month
        </h2>
        <nav className="flex flex-wrap gap-x-4">
          <Link
            to="/projection"
            className="inline-flex min-h-11 items-center rounded-md font-medium underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            See your future
          </Link>
          <Link
            to="/numbers"
            className="inline-flex min-h-11 items-center rounded-md font-medium underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            Your numbers
          </Link>
          <Link
            to="/scenario"
            className="inline-flex min-h-11 items-center rounded-md font-medium underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            Try changes
          </Link>
        </nav>
      </div>
      {graph ? (
        <MonthGraph graph={graph} profile={profile} headingRef={headingRef} />
      ) : (
        <div role="alert">
          <p>That amount is too large to estimate.</p>
          <Link
            to="/start"
            className="inline-flex min-h-11 items-center font-medium underline underline-offset-4"
          >
            Change income and housing
          </Link>
        </div>
      )}
    </div>
  );
}

function MonthGraph({
  graph,
  profile,
  headingRef,
}: {
  graph: FlowGraph;
  profile: FinancialProfile;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const selected = useSankeyStore((state) => state.selected);
  const select = useSankeyStore((state) => state.select);
  const clear = useSankeyStore((state) => state.clear);
  const itemSheet = useItemsStore((state) => state.sheet);
  const openItemSheet = useItemsStore((state) => state.open);
  const changeForm = useScenarioStore((state) => state.form);
  const openChangeForm = useScenarioStore((state) => state.open);
  const navigate = useNavigate();

  const node = graph.nodes.find(({ id }) => id === selected);
  const isGone = selected !== null && selected !== TAX_SETTINGS && !node;
  useEffect(() => {
    // The item was removed, for example in another tab. Without this, its sheet would open again
    // by itself if the item came back.
    if (isGone) {
      clear();
    }
  }, [isGone, clear]);
  // The store outlives the screen, so leaving the screen has to clear the selection.
  useEffect(() => clear, [clear]);

  const savedMessage = useSavedMessage({
    headingRef,
    sheetIsOpen: selected !== null || itemSheet !== null || changeForm !== null,
    content: graph,
  });
  const open = (nodeId: string) => {
    savedMessage.hide();
    select(nodeId);
  };
  // The Node sheet closes in the same step, and first gives the focus back to its Node. So that is
  // where the focus returns to when the form closes.
  const openItem = (sheet: OpenSheet) => {
    clear();
    openItemSheet(sheet);
  };
  const tryChange = (form: OpenChangeForm) => {
    clear();
    openChangeForm(form);
  };
  const onSaved = () => {
    clear();
    savedMessage.show();
  };

  return (
    <>
      <StaleBalances
        startMonth={profile.startMonth}
        onUpdate={() => {
          savedMessage.hide();
          openItemSheet({ kind: 'balances' });
        }}
      />
      <EstimateLine
        graph={graph}
        profile={profile}
        onChange={() => {
          open(TAX_SETTINGS);
        }}
      />
      <ShortfallLine graph={graph} />
      {graph.flows.length > 0 ? (
        <SankeyDiagram graph={graph} profile={profile} onSelect={open} />
      ) : (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-border p-4">
          <p>Add your gross pay to see where your money goes.</p>
          <Button
            onClick={() => {
              open('gross-pay');
            }}
          >
            Add gross pay
          </Button>
        </div>
      )}
      <AmountList graph={graph} profile={profile} onSelect={open} />
      {node ? (
        <NodeSheet
          key={node.id}
          node={node}
          graph={graph}
          profile={profile}
          onClose={clear}
          onSaved={onSaved}
          onOpenItem={openItem}
          onTryChange={tryChange}
        />
      ) : null}
      <ItemSheets profile={profile} onSaved={savedMessage.show} />
      <ChangeSheets
        profile={profile}
        onSaved={() => {
          void navigate('/scenario');
        }}
      />
      {selected === TAX_SETTINGS ? (
        <Sheet title="Tax settings" onClose={clear}>
          <TaxForm assumptions={profile.assumptions} onSaved={onSaved} />
        </Sheet>
      ) : null}
      <SavedMessage isShown={savedMessage.isShown} />
    </>
  );
}

/** The Assumptions behind every amount on the screen. */
function EstimateLine({
  graph,
  profile,
  onChange,
}: {
  graph: FlowGraph;
  profile: FinancialProfile;
  onChange: () => void;
}) {
  const { filingStatus, stateTaxRateBps, taxOverrides } = profile.assumptions;
  return (
    <div className="text-sm text-muted-foreground">
      <div className="flex items-center justify-between gap-2">
        <p>
          {[
            `Estimated with ${String(graph.taxYear)} tax rules`,
            FILING_STATUS_NAMES[filingStatus],
            // A state TaxOverride replaces the rate, so the rate would be misleading.
            taxOverrides.state === undefined
              ? `${bpsToPercentString(stateTaxRateBps)}% state tax`
              : 'your own state tax',
          ].join(' · ')}
        </p>
        <button
          type="button"
          className="min-h-11 min-w-11 shrink-0 rounded-md px-2 font-medium text-foreground underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          onClick={onChange}
        >
          Change
        </button>
      </div>
      {stateTaxRateBps === 0 && taxOverrides.state === undefined ? (
        <p>
          State tax is set to 0%. Most states tax pay, so your real take-home pay could be lower.
        </p>
      ) : null}
    </div>
  );
}

function ShortfallLine({ graph }: { graph: FlowGraph }) {
  const shortfall = graph.nodes.find(({ kind }) => kind === 'shortfall');
  return shortfall ? (
    <p className="flex items-start gap-2 font-medium">
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="mt-0.5 size-5 shrink-0 fill-none stroke-node-shortfall stroke-2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 3 2 20h20L12 3ZM12 10v4M12 17v.01" />
      </svg>
      <span>An estimated {formatCents(shortfall.amount)} a month more goes out than comes in.</span>
    </p>
  ) : null;
}
