import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SolveDraftTransfer } from '@/features/solve/components/SolveDraftTransfer';
import { serializeSolveDraft, type PortableSolveDraft } from '@/features/solve/model/portableDraft';

const draft: PortableSolveDraft = {
  format: 'cf-tracker-solve-draft', version: 1, contestId: 1801, index: 'A',
  language: 'cpp17', source: 'int main() {}', comparison: 'tokens', tests: [{ input: '1', expected: '2' }],
};

function file(read: () => Promise<string>, size = 100): File {
  return { size, text: read } as File;
}

describe('Solve draft transfer', () => {
  it('previews before applying and returns focus after cancel', async () => {
    const apply = vi.fn();
    render(<SolveDraftTransfer draft={draft} disabled={false} onApply={apply} />);
    const input = screen.getByLabelText('Choose a Solve draft bundle');
    const opener = screen.getByRole('button', { name: 'Import draft bundle' });
    fireEvent.change(input, { target: { files: [file(async () => serializeSolveDraft(draft))] } });
    const heading = await screen.findByRole('heading', { name: 'Review draft bundle' });
    expect(heading).toHaveFocus();
    expect(apply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel import' }));
    expect(opener).toHaveFocus();
    expect(apply).not.toHaveBeenCalled();
  });

  it('ignores a late file read and rejects invalid or oversized files', async () => {
    let finish!: (value: string) => void;
    const slow = new Promise<string>(resolve => { finish = resolve; });
    const apply = vi.fn();
    render(<SolveDraftTransfer draft={draft} disabled={false} onApply={apply} />);
    const input = screen.getByLabelText('Choose a Solve draft bundle');
    fireEvent.change(input, { target: { files: [file(() => slow)] } });
    fireEvent.change(input, { target: { files: [file(async () => '{')] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('valid JSON');
    await act(async () => { finish(serializeSolveDraft(draft)); });
    expect(screen.queryByRole('heading', { name: 'Review draft bundle' })).not.toBeInTheDocument();
    fireEvent.change(input, { target: { files: [file(async () => '', 1024 * 1024 + 1)] } });
    expect(screen.getByRole('alert')).toHaveTextContent('larger than 1 MB');
    expect(apply).not.toHaveBeenCalled();
  });

  it('applies only after confirmation and disables import during a run', async () => {
    const apply = vi.fn();
    const view = render(<SolveDraftTransfer draft={draft} disabled={false} onApply={apply} />);
    fireEvent.change(screen.getByLabelText('Choose a Solve draft bundle'), {
      target: { files: [file(async () => serializeSolveDraft(draft))] },
    });
    const confirm = await screen.findByRole('button', { name: 'Apply draft bundle' });
    view.rerender(<SolveDraftTransfer draft={draft} disabled onApply={apply} />);
    expect(confirm).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Import draft bundle' })).toBeDisabled();
    view.rerender(<SolveDraftTransfer draft={draft} disabled={false} onApply={apply} />);
    fireEvent.click(confirm);
    expect(apply).toHaveBeenCalledExactlyOnceWith(draft);
    expect(screen.getByRole('status')).toHaveTextContent('applied in this tab');
  });
});
