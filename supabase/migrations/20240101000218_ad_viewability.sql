-- Ad viewability (12 Dec 2026). The snippet reports when at least half of an
-- ad was in view for one second; /api/ad/view stores that as a "viewable" ad
-- event, one per impression. Reporting only: the billing rollup gives it no
-- cost and counts it in its own column.

alter table public.ad_events drop constraint if exists ad_events_event_type_check;
alter table public.ad_events
  add constraint ad_events_event_type_check check (event_type in ('impression', 'click', 'viewable'));

alter table public.ad_stats_daily add column if not exists viewables bigint not null default 0;
