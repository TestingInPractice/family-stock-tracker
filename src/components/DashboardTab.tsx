import { useEffect, useState } from 'react';
import { db, listTracks } from '../db/db';
import { STATUS_META } from '../constants';
import { computeStatus, isProblem, sortByUrgency } from '../logic/status';
import { buildChartSeries, computeTrackMetrics } from '../logic/metrics';
import type { ChartMetric, ChartStep } from '../logic/metrics';
import { MetricChart } from './MetricChart';
import type { Household, Item, ItemStatus, Op, Place, Track } from '../types';

const PROBLEM_STATUSES: ItemStatus[] = ['expired', 'expiring', 'low', 'excess'];
const URGENT_LIMIT = 15;

interface DashboardTabProps {
  household: Household;
  onChanged: () => void;
  onOpenItem?: (itemId: string) => void;
  activeTrackId?: string;
  onSelectTrack?: (trackId: string) => void;
}

export function DashboardTab({ household, onChanged, onOpenItem, activeTrackId = '', onSelectTrack }: DashboardTabProps) {
  void onChanged; // контракт интерфейса: App может подписаться на изменения в Task 12
  const [items, setItems] = useState<Item[]>([]);
  const [places, setPlaces] = useState<Place[]>([]);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [ops, setOps] = useState<Op[]>([]);
  const [selectedTrackId, setSelectedTrackId] = useState('');
  const [selectedItemId, setSelectedItemId] = useState('');
  const [chartMetric, setChartMetric] = useState<ChartMetric>('spent');
  const [chartStep, setChartStep] = useState<ChartStep>('month');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [allItems, allPlaces, trackRows, allOps] = await Promise.all([
        db.items.toArray(),
        db.places.toArray(),
        listTracks(),
        db.ops.toArray(),
      ]);
      if (cancelled) return;
      setItems(allItems.filter(i => i.deletedAt === null));
      setPlaces(allPlaces.filter(p => p.deletedAt === null));
      setTracks(trackRows);
      setOps(allOps);
      setSelectedTrackId(prev => {
        const preferred = activeTrackId && trackRows.some(t => t.id === activeTrackId) ? activeTrackId : '';
        if (preferred) return preferred;
        return prev && trackRows.some(track => track.id === prev) ? prev : trackRows[0]?.id ?? '';
      });
    })();
    return () => { cancelled = true; };
  }, [household, activeTrackId]);

  useEffect(() => {
    if (activeTrackId && activeTrackId !== selectedTrackId) {
      setSelectedTrackId(activeTrackId);
    }
  }, [activeTrackId, selectedTrackId]);

  const today = new Date();
  const warnDays = household.warnDays;

  const placeById = new Map(places.map(p => [p.id, p]));
  const trackPlaceIds = new Set(
    places.filter(place => place.trackId === selectedTrackId).map(place => place.id),
  );
  const trackItems = items.filter(item => trackPlaceIds.has(item.placeId));

  const counts: Record<ItemStatus, number> = { expired: 0, expiring: 0, low: 0, excess: 0, ok: 0 };
  for (const item of trackItems) counts[computeStatus(item, warnDays, today)] += 1;

  const urgent = sortByUrgency(trackItems, warnDays, today)
    .filter(i => isProblem(computeStatus(i, warnDays, today)))
    .slice(0, URGENT_LIMIT);
  const trackItemIds = new Set(trackItems.map(item => item.id));
  const trackOps = ops.filter(
    op => op.trackId === selectedTrackId || (op.itemId !== null && trackItemIds.has(op.itemId)),
  );
  const metrics = computeTrackMetrics(trackItems, trackOps, today);
  const activeItemId = trackItems.some(item => item.id === selectedItemId)
    ? selectedItemId
    : trackItems[0]?.id ?? '';
  const series = buildChartSeries(
    trackItems, trackOps, activeItemId, chartMetric, chartStep, today,
  );
  const metricLabel = chartMetric === 'spent' ? 'Потрачено' : 'Выброшено';
  const openItem = onOpenItem ?? (() => {});

  return (
    <section>
      <h1>Дашборд</h1>
      <div className="status-cards">
        {PROBLEM_STATUSES.map(s => (
          <div key={s} className="status-card">
            <span className="status-card-emoji">{STATUS_META[s].emoji}</span>
            <span className="status-card-label">{STATUS_META[s].label}</span>
            <span className="status-card-count">{counts[s]}</span>
          </div>
        ))}
      </div>

      <h2>Обзор</h2>
      <div className="metric-cards">
        <div className="metric-card">
          <span className="metric-card-label">Всего</span>
          <span className="metric-card-value">{metrics.totalItems.toLocaleString('ru-RU')}</span>
        </div>
        <div className="metric-card">
          <span className="metric-card-label">Уникальных</span>
          <span className="metric-card-value">{metrics.uniqueItems.toLocaleString('ru-RU')}</span>
        </div>
        <div className="metric-card">
          <span className="metric-card-label">За месяц</span>
          <span className="metric-card-value">{metrics.monthlySpent.toLocaleString('ru-RU')}</span>
        </div>
        <div className="metric-card">
          <span className="metric-card-label">Потрачено</span>
          <span className="metric-card-value">{metrics.totalSpent.toLocaleString('ru-RU')}</span>
        </div>
        <div className="metric-card">
          <span className="metric-card-label">Просрочено</span>
          <span className="metric-card-value">{metrics.expiredItems.toLocaleString('ru-RU')}</span>
        </div>
        <div className="metric-card">
          <span className="metric-card-label">Выброшено</span>
          <span className="metric-card-value">{metrics.totalDiscarded.toLocaleString('ru-RU')}</span>
        </div>
      </div>

      <h2>График</h2>
      <div className="dashboard-chart">
        <div className="dashboard-controls">
          <label>
            Трек
            <select
              value={selectedTrackId}
              onChange={e => {
                const id = e.target.value;
                setSelectedTrackId(id);
                onSelectTrack?.(id);
              }}
            >
              {tracks.length === 0 ? <option value="">Нет треков</option> : null}
              {tracks.map(track => (
                <option key={track.id} value={track.id}>{track.emoji} {track.name}</option>
              ))}
            </select>
          </label>
          <label>
            Позиция
            <select
              value={activeItemId}
              disabled={trackItems.length === 0}
              onChange={e => setSelectedItemId(e.target.value)}
            >
              {trackItems.length === 0 ? <option value="">Нет позиций</option> : null}
              {trackItems.map(item => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>
          </label>
          <label>
            Показатель
            <select
              value={chartMetric}
              onChange={e => setChartMetric(e.target.value as ChartMetric)}
            >
              <option value="spent">Потрачено</option>
              <option value="discarded">Выброшено</option>
            </select>
          </label>
          <label>
            Период
            <select
              value={chartStep}
              onChange={e => setChartStep(e.target.value as ChartStep)}
            >
              <option value="day">Дни</option>
              <option value="week">Недели</option>
              <option value="month">Месяцы</option>
            </select>
          </label>
        </div>
        {tracks.length === 0 ? (
          <p>Сначала создайте трек.</p>
        ) : trackItems.length === 0 ? (
          <p>В этом треке пока нет позиций.</p>
        ) : (
          <MetricChart series={series} metricLabel={metricLabel} />
        )}
      </div>

      <h2>Срочное</h2>
      {urgent.length === 0 ? (
        <p>Всё в порядке 👍</p>
      ) : (
        <ul className="urgent-list">
          {urgent.map(item => {
            const place = placeById.get(item.placeId);
            return (
              <li key={item.id}>
                <button type="button" onClick={() => openItem(item.id)}>
                  <span>{place?.emoji ?? '📦'}</span>
                  <span>{item.name}</span>
                  <span>{place?.name ?? ''}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
