// Hippo privacy invariant: no runtime behavioral telemetry is sent.
// Call sites keep the upstream `track` signature so UI code compiles unchanged.
type EventProps = Record<string, string | number | boolean | undefined>;
type EventMap<T extends Record<string, EventProps>> = T;

type HomeEntryClicked = {
  screen_id: 'home';
  entry_section:
    | 'header'
    | 'balance_card'
    | 'features'
    | 'features_web_entry'
    | 'bottom_bar';
  entry_id: string;
  entry_name: string;
  balance_visibility_after?: 'visible' | 'hidden';
  dapp_origin?: string;
};

export type AnalyticsEvents = EventMap<{
  home_entry_clicked: HomeEntryClicked;
}>;

export type AnalyticsEvent = keyof AnalyticsEvents;

export const track = <_E extends AnalyticsEvent>(
  _event: _E,
  _props: AnalyticsEvents[_E]
) => {
  return undefined;
};
