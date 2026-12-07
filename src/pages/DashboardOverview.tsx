import { useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { IconCalendarPlus, IconChecklist, IconCalendarEvent, IconHourglass, IconUsers } from '@tabler/icons-react';
import type { DashboardData } from '@/hooks/useDashboardData';
import { useEntityCrud } from '@/components/EntityCrud';
import { flowActionFor, countOf } from '@/config/plan';
import type { EnrichedAnwesenheiten } from '@/types/enriched';
import type { Mitglieder, Termine } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import { formatDate, lookupKey } from '@/lib/formatters';
import { appLabel, dateFnsLocale, tx } from '@/i18n';
import { gruss, useClock } from '@/lib/polish';
import { Button } from '@/components/ui/button';
import { DashboardGrid } from '@/components/DashboardGrid';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { WorkList } from '@/components/WorkList';
import { CalendarWidget, useCalendar, type CalendarEvent, type CalendarTone } from '@/components/widgets/CalendarWidget';
import { ChartWidget, type ChartRow } from '@/components/widgets/ChartWidget';
import { dateFnsLocale as _unused } from '@/i18n';

void _unused;

type Filter = 'upcoming' | 'in_planung' | null;

export default function DashboardOverview({ data }: { data: DashboardData }) {
  const { mitglieder, termine } = data;
  const clock = useClock();
  const cal = useCalendar({ initialView: 'month' });
  const [filter, setFilter] = useState<Filter>(null);

  // Footer: the one workflow step a Termin has is a flow (absagen).
  const crud = useEntityCrud(data, {
    footer: (top) => {
      if (top.type !== 'termine') return undefined;
      if (lookupKey(top.record.fields.status) === 'abgesagt') return undefined;
      const go = flowActionFor('termine', 'status', top.record.record_id, 'abgesagt');
      return go ? { label: tx('Termin absagen'), onClick: go } : undefined;
    },
  });
  const enrichedAnwesenheiten: EnrichedAnwesenheiten[] = crud.enriched.anwesenheiten;

  const nowKey = format(clock, "yyyy-MM-dd'T'HH:mm");
  const startOf = (t: Termine) => (t.fields.beginn ?? '').slice(0, 16);
  const endOf = (t: Termine) => (t.fields.ende ?? t.fields.beginn ?? '').slice(0, 16);
  const isCancelled = (t: Termine) => lookupKey(t.fields.status) === 'abgesagt';

  const upcoming = useMemo(
    () => termine.filter(t => !isCancelled(t) && !!t.fields.beginn && endOf(t) >= nowKey)
      .sort((a, b) => startOf(a).localeCompare(startOf(b))),
    [termine, nowKey],
  );
  const inPlanung = useMemo(() => upcoming.filter(t => lookupKey(t.fields.status) === 'in_planung'), [upcoming]);
  const lastTermin = useMemo(
    () => termine.filter(t => !isCancelled(t) && !!t.fields.beginn && startOf(t) <= nowKey)
      .sort((a, b) => startOf(b).localeCompare(startOf(a)))[0],
    [termine, nowKey],
  );

  const anwByTermin = useMemo(() => {
    const m = new Map<string, EnrichedAnwesenheiten[]>();
    for (const a of enrichedAnwesenheiten) {
      const id = extractRecordId(a.fields.termin);
      if (!id) continue;
      const list = m.get(id) ?? [];
      list.push(a);
      m.set(id, list);
    }
    return m;
  }, [enrichedAnwesenheiten]);

  const lastAnw = lastTermin ? anwByTermin.get(lastTermin.record_id) ?? [] : [];
  const lastPresent = lastAnw.filter(a => lookupKey(a.fields.anwesenheitsstatus) === 'anwesend').length;
  const lastPct = lastAnw.length > 0 ? Math.round((lastPresent / lastAnw.length) * 100) : null;

  const toneOf = (t: Termine): CalendarTone => {
    const k = lookupKey(t.fields.status);
    return k === 'fest' ? 'primary' : k === 'in_planung' ? 'warning' : 'default';
  };

  const shownTermine = termine.filter(t => {
    if (filter === 'upcoming') return upcoming.includes(t);
    if (filter === 'in_planung') return inPlanung.includes(t);
    return true;
  });

  const events: CalendarEvent[] = shownTermine
    .filter(t => !!t.fields.beginn)
    .map(t => ({
      id: `termin:${t.record_id}`,
      start: t.fields.beginn!.slice(0, 16),
      end: t.fields.ende?.slice(0, 16),
      title: t.fields.titel ?? tx('Ohne Titel'),
      subtitle: t.fields.ort,
      tone: toneOf(t),
    }));

  const terminById = (id: string) => termine.find(t => t.record_id === id);
  const openTermin = (id: string) => {
    const t = terminById(id);
    if (t) crud.termine.openDetail(t);
  };

  const when = (t: Termine) =>
    t.fields.beginn
      ? `${formatDate(t.fields.beginn)}, ${format(parseISO(t.fields.beginn), 'HH:mm')}`
      : '';

  // Context line — names the next/last Termin in every branch.
  const next = upcoming[0];
  const context = next
    ? tx`Als Nächstes: ${next.fields.titel ?? ''} am ${when(next)}${next.fields.ort ? ' · ' + next.fields.ort : ''}.`
    : lastTermin
      ? tx`Kein Termin geplant — zuletzt war „${lastTermin.fields.titel ?? ''}“ am ${formatDate(lastTermin.fields.beginn)}.`
      : tx('Noch keine Termine — lege den ersten Termin für den Chor an.');

  // Chart rows
  const anwRows: ChartRow<EnrichedAnwesenheiten>[] = lastAnw.map(a => ({ id: `anwesenheit:${a.record_id}`, data: a }));
  const mitgliedRows: ChartRow<Mitglieder>[] = mitglieder.map(m => ({ id: `mitglied:${m.record_id}`, data: m }));

  // Anwesenheit je Termin (grouped), newest first
  const groupedTermine = termine
    .filter(t => anwByTermin.has(t.record_id))
    .sort((a, b) => startOf(b).localeCompare(startOf(a)));

  const countStatus = (list: EnrichedAnwesenheiten[], key: string) =>
    list.filter(a => lookupKey(a.fields.anwesenheitsstatus) === key).length;

  const cancelledCount = termine.filter(isCancelled).length;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{gruss(clock)}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{context}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <a href="#/intents/anwesenheit-erfassen">
              <IconChecklist size={16} className="shrink-0" />
              <span>{tx('Anwesenheit erfassen')}</span>
            </a>
          </Button>
          {crud.termine.canWrite && (
            <Button onClick={() => crud.termine.openCreate({ status: 'in_planung' })}>
              <IconCalendarPlus size={16} className="shrink-0" />
              <span>{tx('Neuer Termin')}</span>
            </Button>
          )}
        </div>
      </div>

      <DashboardGrid
        variant="wide"
        kpis={
          <StatStrip>
            <StatStripItem
              title={tx('Kommende Termine')}
              value={upcoming.length}
              icon={<IconCalendarEvent size={16} className="text-muted-foreground" />}
              onClick={() => setFilter(f => (f === 'upcoming' ? null : 'upcoming'))}
              active={filter === 'upcoming'}
            />
            <StatStripItem
              title={tx('Noch in Planung')}
              value={inPlanung.length}
              icon={<IconHourglass size={16} className="text-muted-foreground" />}
              tone={inPlanung.length > 0 ? 'warning' : 'default'}
              onClick={() => setFilter(f => (f === 'in_planung' ? null : 'in_planung'))}
              active={filter === 'in_planung'}
            />
            <StatStripItem
              title={lastTermin ? tx`Anwesend: ${lastTermin.fields.titel ?? ''}` : tx('Anwesenheit zuletzt')}
              value={lastPct === null ? tx('Nicht erfasst') : `${lastPct} %`}
              icon={<IconUsers size={16} className="text-muted-foreground" />}
              tone={lastPct !== null && lastPct >= 80 ? 'success' : 'default'}
            />
          </StatStrip>
        }
        primary={
          <CalendarWidget
            events={events}
            view={cal.view}
            referenceDate={cal.cursor}
            locale={dateFnsLocale()}
            onViewChange={cal.setView}
            onCursorChange={cal.setCursor}
            onEventClick={ev => openTermin(ev.id.split(':')[1] ?? '')}
            onRangeCreate={crud.termine.canWrite ? (start, end) => {
              crud.termine.openCreate({
                status: 'in_planung',
                beginn: format(start, "yyyy-MM-dd'T'HH:mm"),
                ende: format(end, "yyyy-MM-dd'T'HH:mm"),
              });
            } : undefined}
            renderEvent={(ev) => {
              const cancelled = ev.tone === 'default';
              const cls = ev.tone === 'primary'
                ? 'bg-primary/15 text-primary'
                : ev.tone === 'warning'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-muted text-muted-foreground line-through';
              return (
                <div className={`flex min-w-0 items-center gap-1 rounded-md px-2 py-1 text-xs ${cls} ${cancelled ? 'opacity-70' : 'font-medium'}`}>
                  <span className="truncate">{ev.title}</span>
                </div>
              );
            }}
          />
        }
        aside={
          <>
            <WorkList
              title={tx('Anstehende Termine')}
              max={5}
              items={upcoming.map(t => {
                const go = flowActionFor('termine', 'status', t.record_id, 'abgesagt');
                const planning = lookupKey(t.fields.status) === 'in_planung';
                return {
                  id: t.record_id,
                  title: t.fields.titel ?? tx('Ohne Titel'),
                  secondLine: (
                    <>
                      <span className={planning ? 'font-medium text-amber-700' : 'font-medium text-primary'}>
                        {t.fields.status?.label}
                      </span>
                      <span className="text-muted-foreground"> · {when(t)}</span>
                    </>
                  ),
                  action: go ? { label: tx('Absagen'), onClick: go } : undefined,
                };
              })}
              onItemClick={openTermin}
              empty={{
                text: cancelledCount > 0
                  ? tx`Nichts geplant — ${countOf('termine', cancelledCount, appLabel('termine'))} abgesagt.`
                  : tx('Nichts geplant — lege den nächsten Termin an.'),
                action: crud.termine.canWrite
                  ? { label: tx('Neuer Termin'), onClick: () => crud.termine.openCreate({ status: 'in_planung' }) }
                  : undefined,
              }}
            />
            <WorkList
              title={tx('Anwesenheit je Termin')}
              max={5}
              items={groupedTermine.map(t => {
                const list = anwByTermin.get(t.record_id) ?? [];
                const fehlt = countStatus(list, 'unentschuldigt');
                return {
                  id: t.record_id,
                  title: t.fields.titel ?? tx('Ohne Titel'),
                  secondLine: (
                    <>
                      <span className="font-medium text-emerald-700">{tx`${countStatus(list, 'anwesend')} anwesend`}</span>
                      <span className="text-muted-foreground"> · {tx`${countStatus(list, 'entschuldigt')} entschuldigt`} · </span>
                      <span className={fehlt > 0 ? 'font-medium text-destructive' : 'text-muted-foreground'}>{tx`${fehlt} gefehlt`}</span>
                    </>
                  ),
                };
              })}
              onItemClick={openTermin}
              empty={{ text: tx('Noch keine Anwesenheit erfasst — starte mit dem letzten Termin.') }}
            />
            {lastTermin && anwRows.length > 0 && (
              <ChartWidget<EnrichedAnwesenheiten>
                title={tx`Anwesenheit: ${lastTermin.fields.titel ?? ''}`}
                rows={anwRows}
                dimension={{ kind: 'category', accessor: r => r.data.fields.anwesenheitsstatus, label: tx('Status') }}
                tone={seg => (seg.key === 'unentschuldigt' ? 'destructive' : 'default')}
              />
            )}
            {mitglieder.length > 0 && (
              <ChartWidget<Mitglieder>
                title={tx('Mitglieder je Stimme')}
                rows={mitgliedRows}
                dimension={{ kind: 'category', accessor: r => r.data.fields.stimme, label: tx('Stimme'), mark: 'donut' }}
              />
            )}
          </>
        }
      />
      {crud.surfaces}
    </div>
  );
}
