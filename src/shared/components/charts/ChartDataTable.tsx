import { useState } from 'react';

export interface ChartTableData {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly string[])[];
  readonly note?: string;
}

const PAGE_SIZE = 25;

/** A native, keyboard-accessible alternative to the plotted values. */
export function ChartDataTable({ title, columns, rows, note }: ChartTableData & { title: string }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const lastPage = Math.max(0, Math.ceil(rows.length / PAGE_SIZE) - 1);
  const currentPage = Math.min(page, lastPage);
  const start = currentPage * PAGE_SIZE;
  const end = Math.min(start + PAGE_SIZE, rows.length);

  if (rows.length === 0) return null;

  return (
    <details
      className="mt-4 min-w-0 rounded-lg border border-[rgb(var(--card-border))] p-3 text-sm text-[rgb(var(--foreground))]"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary aria-label={`View ${title} data table`} className="cursor-pointer font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
        View data table
      </summary>
      {open && (
        <div className="mt-3 min-w-0">
          {note && <p className="mb-2">{note}</p>}
          <table className="w-full table-fixed border-collapse text-left text-sm">
            <caption className="sr-only">{title} data</caption>
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column} scope="col" className="break-words border-b border-[rgb(var(--card-border))] px-1 py-2 align-top font-semibold">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(start, end).map((row, index) => (
                <tr key={start + index}>
                  {row.map((value, columnIndex) => columnIndex === 0 ? (
                    <th key={columnIndex} scope="row" className="break-words border-b border-[rgb(var(--card-border))] px-1 py-2 align-top font-medium">
                      {value}
                    </th>
                  ) : (
                    <td key={columnIndex} className="break-words border-b border-[rgb(var(--card-border))] px-1 py-2 align-top">
                      {value}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {lastPage > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button type="button" aria-disabled={currentPage === 0} onClick={() => setPage(Math.max(0, currentPage - 1))}
                className="rounded border border-[rgb(var(--card-border))] px-3 py-2 aria-disabled:opacity-60">
                Previous rows
              </button>
              <span role="status">Rows {start + 1}–{end} of {rows.length}</span>
              <button type="button" aria-disabled={currentPage === lastPage} onClick={() => setPage(Math.min(lastPage, currentPage + 1))}
                className="rounded border border-[rgb(var(--card-border))] px-3 py-2 aria-disabled:opacity-60">
                Next rows
              </button>
            </div>
          )}
        </div>
      )}
    </details>
  );
}
