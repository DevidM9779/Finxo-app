import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { flowGraphGoldenCases } from '@/engine/__fixtures__/flowGraphs';
import { buildFlowGraph } from '@/engine/cashflow/buildFlowGraph';
import { taxYear2026 } from '@/engine/tax/taxYear2026';
import { SankeyDiagram } from '@/features/sankey/SankeyDiagram';
import { sampleIds, sampleProfile } from '@/schemas/__fixtures__/profile';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';

function renderDiagram(profile: FinancialProfile) {
  const graph = buildFlowGraph(profile, taxYear2026);
  const onSelect = vi.fn<(nodeId: string) => void>();
  const { container } = render(
    <SankeyDiagram graph={graph} profile={profile} onSelect={onSelect} />,
  );
  /** The shape of a Flow. They are drawn in the FlowGraph's order. */
  const flowShape = (source: string, target: string) => {
    const index = graph.flows.findIndex((f) => f.source === source && f.target === target);
    const shape = container.querySelectorAll('path')[index];
    if (!shape) {
      throw new Error(`No Flow from ${source} to ${target}`);
    }
    return shape;
  };
  return { onSelect, flowShape, container };
}

const golden = (id: string) =>
  FinancialProfileSchema.parse(flowGraphGoldenCases.find((c) => c.id === id)?.profile);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SankeyDiagram', () => {
  it('draws every Node with a Flow as a button with its name and amount (AC-15)', () => {
    renderDiagram(sampleProfile);
    expect(screen.getAllByRole('button')).toHaveLength(17);
    for (const name of [
      'Gross pay, $8,000.00 a month',
      'Take-home pay, $6,233.13 a month',
      'Housing, $500.00 a month',
      'Home loan, $1,199.10 a month',
      'Unallocated, $3,234.03 a month',
    ]) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
    expect(screen.getByText('Housing')).toBeInTheDocument();
    expect(screen.getByText('$500.00')).toBeInTheDocument();
  });

  it('selects a Node on tap, Enter and Space (AC-19)', async () => {
    const user = userEvent.setup();
    const { onSelect } = renderDiagram(sampleProfile);
    const housing = screen.getByRole('button', { name: /^Housing/ });

    await user.click(housing);
    act(() => {
      housing.focus();
    });
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    await user.keyboard('x');
    expect(onSelect.mock.calls).toEqual([
      ['expense:housing'],
      ['expense:housing'],
      ['expense:housing'],
    ]);
  });

  it('selects the target of a tapped Flow (AC-19)', async () => {
    const user = userEvent.setup();
    const { onSelect, flowShape } = renderDiagram(sampleProfile);
    const the401k = `account:${sampleIds.account401k}`;
    await user.click(flowShape('gross-pay', 'tax:federal'));
    await user.click(flowShape('gross-pay', 'take-home-pay'));
    await user.click(flowShape('employer-match', the401k));
    expect(onSelect.mock.calls).toEqual([['tax:federal'], ['take-home-pay'], [the401k]]);
  });

  it('selects the source for Flows from Other income and Shortfall (AC-19)', async () => {
    const user = userEvent.setup();
    const other = renderDiagram(sampleProfile);
    await user.click(other.flowShape('other-income', 'take-home-pay'));
    expect(other.onSelect).toHaveBeenCalledExactlyOnceWith('other-income');

    const short = renderDiagram(golden('F2'));
    await user.click(short.flowShape('shortfall', 'take-home-pay'));
    expect(short.onSelect).toHaveBeenCalledExactlyOnceWith('shortfall');
  });

  it('shortens long names in the diagram only, and shows markup as text (EC-10)', () => {
    const [homeLoan, creditCard] = sampleProfile.debts;
    if (!homeLoan || !creditCard) {
      throw new Error('sampleProfile has two Debts');
    }
    const { container } = renderDiagram({
      ...sampleProfile,
      debts: [
        { ...homeLoan, name: '<b>Rent</b>' },
        { ...creditCard, name: 'Credit card with a very long name' },
      ],
    });
    expect(screen.getByText('<b>Rent</b>')).toBeInTheDocument();
    expect(container.querySelector('b')).toBeNull();
    expect(screen.getByText(/^Credit card.*…$/)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Credit card with a very long name, $150.00 a month' }),
    ).toBeInTheDocument();
  });

  it('is 343px wide where the width cannot be measured', () => {
    const { container } = renderDiagram(sampleProfile);
    expect(container.querySelector('svg')).toHaveAttribute('width', '343');
  });

  it('follows the width of its container (EC-13)', () => {
    let resize: (width: number) => void = () => undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: (entries: { contentRect: { width: number } }[]) => void) {
          resize = (width) => {
            callback([{ contentRect: { width } }]);
          };
        }
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    const { container } = renderDiagram(sampleProfile);
    act(() => {
      resize(288);
    });
    expect(container.querySelector('svg')).toHaveAttribute('width', '288');
    // A hidden element has no width: keep the last useful one.
    act(() => {
      resize(0);
    });
    expect(container.querySelector('svg')).toHaveAttribute('width', '288');
  });
});
