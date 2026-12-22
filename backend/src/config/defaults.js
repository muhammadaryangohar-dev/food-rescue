// Default values for SystemConfig (proposal: "rules, thresholds and weights are
// default design values ... kept configurable"). The seed copies these into the
// system_config table; admins change them from the configuration panel.
export const CONFIG_DEFAULTS = {
  // ---- Allocations / rescue (Member 1)
  OFFER_RESPONSE_MINUTES: { value: '30', description: 'Minutes an NGO has to accept or reject a proposed offer' },
  PICKUP_WINDOW_MINUTES: { value: '120', description: 'Minutes after acceptance within which food must be picked up (capped by collection deadline)' },
  CLAIM_WINDOW_MINUTES: { value: '45', description: 'Minutes a volunteer has to pick up after claiming a task before the claim is released' },
  OTP_MAX_ATTEMPTS: { value: '5', description: 'Wrong OTP attempts before a rescue task is locked' },
  MIN_ALLOCATION_SERVINGS: { value: '5', description: 'Smallest allocation the engine will create (servings)' },
  SWEEP_MIN_INTERVAL_SECONDS: { value: '15', description: 'Minimum seconds between expire-on-read checks' },
  VOLUNTEER_NO_SHOW_LIMIT: { value: '3', description: 'No-shows after which a volunteer can no longer claim tasks' },

  // ---- Food Riders (Member 1)
  RIDER_MAX_ORGANISATIONS: { value: '3', description: 'Organisations a rider can apply to or belong to at once' },
  RIDER_PRIORITY_MINUTES: { value: '15', description: 'Not used since 2026-12-13: riders now take only the tasks of the NGOs that approved them' },
  RIDER_MAX_ACTIVE_TASKS: { value: '2', description: 'Single tasks a rider can hold at once (a pooled trip needs no other active task)' },
  RIDER_LATE_UNCLAIM_MINUTES: { value: '10', description: 'Not used since 2026-12-13: late releases count as rider cancellations (RIDER_CANCEL_*)' },
  RIDER_APPLICATION_EXPIRY_DAYS: { value: '7', description: 'Days an organisation has to answer a rider application before it expires' },
  RIDER_REAPPLY_DAYS: { value: '7', description: 'Days a rider must wait after a rejection or removal before applying to the same organisation again' },
  RIDER_RATING_WINDOW_HOURS: { value: '48', description: 'Hours after a delivery during which it can be rated' },
  RIDER_MIN_RATINGS: { value: '5', description: 'Ratings needed before an average rating is shown' },
  RIDER_LOW_RATING: { value: '3', description: 'An average below this sends the rider a warning' },

  // ---- Change list 2026-12-13
  PICKUP_CODE_MINUTES: { value: '5', description: 'Minutes a pickup code is valid after the collector presses "I have arrived" at the restaurant' },
  DELIVERY_CODE_MINUTES: { value: '10', description: 'Minutes a delivery code is valid after the collector presses "I have arrived" at the NGO' },
  HANDOVER_BUFFER_MINUTES: { value: '15', description: 'Minutes added to the travel time for the handovers (Collect by must leave travel time plus this before Safe until)' },
  RIDER_FREE_CANCEL_MINUTES: { value: '5', description: 'A rider may give a task back within this many minutes of claiming it (before arriving) without penalty' },
  RIDER_CANCEL_WINDOW_DAYS: { value: '30', description: 'Days over which late cancellations are counted' },
  RIDER_CANCEL_WARNING: { value: '2', description: 'Late cancellations (within the window) that give the rider a warning' },
  TRIP_EXTRA_PICKUP_RS: { value: '100', description: 'Pooled trip: rupees added to the trip fare for each pickup after the first (shared by the stops), so pooling never pays less than single rides' },
  TRIP_MAX_SPREAD_KM: { value: '8', description: 'A pooled trip only groups pickups within this many km of each other (farther ones become another trip)' },
  RIDER_CHECK_HOURS: { value: '24', description: 'Admins are reminded about a new rider still waiting for the admin check after this many hours' },
  RIDER_CANCEL_BLOCK: { value: '3', description: "Late cancellations (within the window) after which the task's NGO blocks the rider until it lifts the block" },

  // ---- Matching (Member 2 reads these)
  NEAR_EXPIRY_HOURS: { value: '2', description: 'Below this many hours to safe-until, the near-expiry rule applies' },
  NEAR_EXPIRY_RADIUS_KM: { value: '5', description: 'Max distance for near-expiry food' },
  AVERAGE_SPEED_KMH: { value: '25', description: 'Average travel speed for arrival estimates' },
  WEIGHT_FRESHNESS: { value: '30', description: 'Score weight: freshness' },
  WEIGHT_FEASIBILITY: { value: '25', description: 'Score weight: collection feasibility' },
  WEIGHT_QUANTITY_FIT: { value: '20', description: 'Score weight: quantity fit' },
  WEIGHT_PROXIMITY: { value: '15', description: 'Score weight: proximity' },
  WEIGHT_FAIRNESS: { value: '10', description: 'Score weight: fairness' },
};
