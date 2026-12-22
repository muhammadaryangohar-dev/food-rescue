// Every backend endpoint the front-end uses, grouped by module. Paths and bodies
// follow backend/src/modules/*/*.routes.js. Each function returns the useful part
// of the response.
import { API_URL, get, getToken, patch, post, put, request } from './client.js';

const pick = (key) => (data) => data[key];

export const authApi = {
  // portal: the login page used (RESTAURANT, MARQUEE_CATERER, NGO, VOLUNTEER, ADMIN); optional
  login: (email, password, portal) => post('/auth/login', portal ? { email, password, portal } : { email, password }),
  register: (body) => post('/auth/register', body),
  me: () => get('/auth/me').then(pick('user')),
  updateMe: (body) => patch('/auth/me', body).then(pick('user')),
  changePassword: (currentPassword, newPassword) => post('/auth/change-password', { currentPassword, newPassword }),
};

export const publicApi = {
  areas: () => get('/areas').then(pick('areas')),
  // forWho: 'RESTAURANT' or 'EVENT' (marquees) for the donor's own list; omit for all (NGOs)
  categories: (forWho) => get('/categories', forWho ? { for: forWho } : undefined).then(pick('categories')),
  ngos: (query) => get('/ngos', query),
  restaurants: (query) => get('/public/restaurants', query),
  // Food Rescue Partners: donating restaurants that chose to be listed
  partners: (query) => get('/public/partners', query),
  // Latest delivered rescues for the live ticker (names only for listed partners / directory NGOs)
  activity: (limit) => get('/public/activity', limit ? { limit } : undefined).then(pick('activity')),
  fares: () => get('/public/fares').then(pick('fares')),
  reasons: () => get('/public/reasons'),
};

// Uploaded files: certificate, CNIC and face pictures, driving licence, vehicle papers
export const documentApi = {
  upload: (body) => post('/documents', body).then(pick('document')),
  mine: () => get('/documents/mine').then(pick('documents')),
  // The file needs the login token, so it is fetched and shown through an object URL
  fileUrl: async (id) => {
    const res = await fetch(`${API_URL}/documents/${id}/file`, { method: 'GET', headers: { Authorization: `Bearer ${getToken()}` } });
    if (!res.ok) throw new Error('This document cannot be opened');
    const blob = typeof res.blob === 'function' ? await res.blob() : new Blob([]);
    return URL.createObjectURL(blob);
  },
};

export const categoryApi = {
  create: (body) => post('/categories', body).then(pick('category')),
  update: (id, body) => patch(`/categories/${id}`, body).then(pick('category')),
};

export const listingApi = {
  list: (query) => get('/listings', query).then(pick('listings')),
  get: (id) => get(`/listings/${id}`).then(pick('listing')),
  create: (body) => post('/listings', body).then(pick('listing')),
  update: (id, body) => patch(`/listings/${id}`, body).then(pick('listing')),
  withdraw: (id, reason) => post(`/listings/${id}/withdraw`, reason ? { reason } : {}),
};

export const requestApi = {
  list: (query) => get('/requests', query).then(pick('requests')),
  get: (id) => get(`/requests/${id}`).then(pick('request')),
  create: (body) => post('/requests', body).then(pick('request')),
  update: (id, body) => patch(`/requests/${id}`, body).then(pick('request')),
  cancel: (id, reason) => post(`/requests/${id}/cancel`, reason ? { reason } : {}),
  matchDecisions: (id) => get(`/requests/${id}/match-decisions`),
};

export const allocationApi = {
  list: (query) => get('/allocations', query).then(pick('allocations')),
  get: (id) => get(`/allocations/${id}`).then(pick('allocation')),
  timeline: (id) => get(`/allocations/${id}/timeline`).then(pick('timeline')),
  accept: (id, selfCollect) => post(`/allocations/${id}/accept`, { selfCollect }),
  reject: (id, reason) => post(`/allocations/${id}/reject`, { reason }),
  cancel: (id, reason) => post(`/allocations/${id}/cancel`, reason ? { reason } : {}),
};

export const taskApi = {
  available: (all) => get('/tasks/available', all ? { all: 'true' } : undefined).then(pick('tasks')),
  trips: (all) => get('/tasks/trips', all ? { all: 'true' } : undefined).then(pick('trips')),
  myTrips: () => get('/tasks/trips/mine').then(pick('trips')),
  mine: (status) => get('/tasks/mine', { status }).then(pick('tasks')),
  get: (id) => get(`/tasks/${id}`).then(pick('task')),
  route: (id) => get(`/tasks/${id}/route`).then(pick('route')),
  claim: (id) => post(`/tasks/${id}/claim`),
  claimTrip: (ngoId, taskIds) => post(`/tasks/trips/${ngoId}/claim`, { taskIds }),
  // A reason is required: { reasonCode, note? } from publicApi.reasons().riderCancellation
  unclaim: (id, reason) => post(`/tasks/${id}/unclaim`, reason),
  // stop: 'PICKUP' (makes the pickup code) or 'DROPOFF' (makes the delivery code)
  arrived: (id, stop) => post(`/tasks/${id}/arrived`, { stop }).then(pick('task')),
  // The restaurant / marquee makes a backup pickup code when the collector cannot show theirs
  backupCode: (id) => post(`/tasks/${id}/backup-code`).then(pick('task')),
  // extra: { reasonCode?, note? } when fewer servings than expected
  pickup: (id, code, quantity, extra = {}) => post(`/tasks/${id}/pickup`, { code, quantity, ...extra }),
  pickupCount: (id, quantity, extra = {}) => post(`/tasks/${id}/pickup/count`, { quantity, ...extra }),
  deliver: (id, code, quantity, extra = {}) => post(`/tasks/${id}/deliver`, { code, quantity, ...extra }),
  // A pooled trip at the NGO: one code, each stop's count. items: [{ taskId, quantity, reasonCode?, note? }]
  deliverTrip: (code, items) => post('/tasks/trips/deliver', { code, items }),
  deliveryCount: (id, quantity, extra = {}) => post(`/tasks/${id}/delivery/count`, { quantity, ...extra }),
  rejectQuality: (id, reason) => post(`/tasks/${id}/reject-quality`, { reason }),
  rating: (id) => get(`/tasks/${id}/rating`).then(pick('rating')),
  rate: (id, body) => post(`/tasks/${id}/rating`, body).then(pick('rating')),
};

export const riderApi = {
  // rider side
  organisations: (query) => get('/riders/organisations', query).then(pick('organisations')),
  applications: () => get('/riders/applications').then(pick('applications')),
  apply: (organisationId, note) => post('/riders/applications', note ? { organisationId, note } : { organisationId }),
  leave: (membershipId) => post(`/riders/applications/${membershipId}/leave`),
  setDuty: (onDuty) => patch('/riders/me/duty', { onDuty }),
  myRecord: () => get('/riders/me/record').then(pick('record')),
  myStatus: () => get('/riders/me/status').then(pick('status')),
  setLocation: (latitude, longitude) => patch('/riders/me/location', { latitude, longitude }),
  earnings: () => get('/riders/me/earnings').then(pick('earnings')),
  // "I got paid" (CONFIRMED) or "Not paid" (DISPUTED, with a reason) for rides the NGO marked paid
  answerPay: (taskIds, answer, reason) => post('/riders/me/earnings/answer', { taskIds, answer, ...(reason ? { reason } : {}) }),
  vehicles: () => get('/riders/me/vehicles').then(pick('vehicles')),
  addVehicle: (body) => post('/riders/me/vehicles', body).then(pick('vehicle')),
  activateVehicle: (id) => post(`/riders/me/vehicles/${id}/activate`).then(pick('vehicle')),
  removeVehicle: (id) => request('DELETE', `/riders/me/vehicles/${id}`),
  // organisation side
  organisationRiders: (status) => get('/riders/organisation', { status }).then(pick('riders')),
  decide: (membershipId, body) => patch(`/riders/organisation/${membershipId}`, body),
  myOrganisationRating: () => get('/riders/organisation/rating').then(pick('rating')),
  terms: () => get('/riders/organisation/terms').then(pick('terms')),
  payouts: (paid) => get('/riders/organisation/payouts', paid === undefined ? undefined : { paid: String(paid) }),
  markPaid: (taskIds) => post('/riders/organisation/payouts/pay', { taskIds }),
};

export const reportApi = {
  list: (status) => get('/reports', { status }).then(pick('reports')),
  create: (body) => post('/reports', body).then(pick('report')),
};

export const notificationApi = {
  list: () => get('/notifications').then(pick('notifications')),
  unreadCount: () => get('/notifications/unread-count').then(pick('count')),
  markRead: (id) => patch(`/notifications/${id}/read`, {}),
  markAll: () => post('/notifications/read-all'),
};

export const reliabilityApi = {
  mine: () => get('/reliability/me').then(pick('reliability')),
};

export const foodApi = {
  items: (query) => get('/food/items', query).then(pick('items')),
  createItem: (body) => post('/food/items', body).then(pick('item')),
  forecast: (date) => get('/food/forecast', { date }),
  savePlan: (body) => post('/food/records/plan', body),
  saveActuals: (body) => patch('/food/records/actuals', body).then(pick('record')),
  records: (query) => get('/food/records', query).then(pick('records')),
  summary: (days) => get('/food/summary', { days }),
  exceptions: (query) => get('/food/exceptions', query),
  addException: (body) => post('/food/exceptions', body).then(pick('exception')),
  removeException: (id) => request('DELETE', `/food/exceptions/${id}`),
  addExtra: (body) => post('/food/records/extra', body),
  bookings: (query) => get('/food/bookings', query),
  addBooking: (body) => post('/food/bookings', body),
  removeBooking: (id) => request('DELETE', `/food/bookings/${id}`),
};

export const eventApi = {
  list: (status) => get('/events', { status }).then(pick('events')),
  get: (id) => get(`/events/${id}`).then(pick('event')),
  create: (body) => post('/events', body).then(pick('event')),
  update: (id, body) => patch(`/events/${id}`, body).then(pick('event')),
  complete: (id) => post(`/events/${id}/complete`),
  leftovers: (id, body) => post(`/events/${id}/leftovers`, body),
  types: (guests) => get('/events/types', guests ? { guests } : undefined).then(pick('types')),
  suggestedMenu: (id, eventType) => post(`/events/${id}/suggested-menu`, eventType ? { eventType } : {}).then(pick('event')),
};

export const insightApi = {
  impact: (query) => get('/impact/summary', query),
  fairness: (days) => get('/fairness', { days }),
};

export const adminApi = {
  payDisputes: () => get('/admin/rider-pay/disputes').then(pick('disputes')),
  resolvePayDispute: (taskId, outcome, note) => post(`/admin/rider-pay/${taskId}/resolve`, { outcome, note }),
  verifications: (status) => get('/admin/verifications', { status }),
  // extra: { reasonCode, note? } when rejecting (reasons from adminApi.reasons())
  setOrganisation: (id, status, extra = {}) => patch(`/admin/organisations/${id}/verification`, { status, ...extra }),
  setRider: (id, status, extra = {}) => patch(`/admin/volunteers/${id}/verification`, { status, ...extra }),
  reasons: () => get('/admin/reasons'),
  organisation: (id) => get(`/admin/organisations/${id}`).then(pick('organisation')),
  volunteer: (id) => get(`/admin/volunteers/${id}`).then(pick('volunteer')),
  setLicence: (id, body) => patch(`/admin/organisations/${id}/licence`, body).then(pick('organisation')),
  warmMaps: (geocode) => post('/admin/maps/warm', geocode ? { geocode: true } : {}).then(pick('maps')),
  mapsStatus: () => get('/admin/maps/warm').then(pick('maps')),
  setBlocked: (id, blocked, reason) => patch(`/admin/organisations/${id}/block`, reason ? { blocked, reason } : { blocked }).then(pick('organisation')),
  users: (query) => get('/admin/users', query).then(pick('users')),
  setUserActive: (id, active) => patch(`/admin/users/${id}/active`, { active }),
  reliability: (role) => get('/admin/reliability', { role }).then(pick('scores')),
  config: () => get('/admin/config').then(pick('config')),
  setConfig: (key, value) => put(`/admin/config/${key}`, { value }),
  sweep: () => post('/admin/sweep').then(pick('sweep')),
  runMatching: () => post('/admin/matching/run'),
  compareWeights: (weightSets) => post('/admin/matching/compare', { weightSets }),
  concurrencyDemo: (attempts, compare) => post('/admin/demo/concurrency', { attempts, compare }),
  manualAllocation: (body) => post('/admin/allocations', body),
  unlockTask: (id) => post(`/admin/tasks/${id}/unlock`),
  simulateExpiry: (body) => post('/admin/simulate/expire', body),
  resolveReport: (id, body) => patch(`/admin/reports/${id}/resolve`, body),
  organisationRating: (id) => get(`/riders/organisations/${id}/rating`).then(pick('rating')),
};
