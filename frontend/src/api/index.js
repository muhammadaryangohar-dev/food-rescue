// Every backend endpoint the front-end uses, grouped by module. Paths and bodies
// follow backend/src/modules/*/*.routes.js. Each function returns the useful part
// of the response.
import { get, patch, post, put } from './client.js';

const pick = (key) => (data) => data[key];

export const authApi = {
  login: (email, password) => post('/auth/login', { email, password }),
  register: (body) => post('/auth/register', body),
  me: () => get('/auth/me').then(pick('user')),
  updateMe: (body) => patch('/auth/me', body).then(pick('user')),
  changePassword: (currentPassword, newPassword) => post('/auth/change-password', { currentPassword, newPassword }),
};

export const publicApi = {
  areas: () => get('/areas').then(pick('areas')),
  categories: () => get('/categories').then(pick('categories')),
  ngos: (query) => get('/ngos', query),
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
  claim: (id) => post(`/tasks/${id}/claim`),
  claimTrip: (ngoId, taskIds) => post(`/tasks/trips/${ngoId}/claim`, { taskIds }),
  unclaim: (id) => post(`/tasks/${id}/unclaim`),
  pickup: (id, code, quantity) => post(`/tasks/${id}/pickup`, { code, quantity }),
  deliver: (id, code, quantity) => post(`/tasks/${id}/deliver`, { code, quantity }),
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
  // organisation side
  organisationRiders: (status) => get('/riders/organisation', { status }).then(pick('riders')),
  decide: (membershipId, body) => patch(`/riders/organisation/${membershipId}`, body),
  myOrganisationRating: () => get('/riders/organisation/rating').then(pick('rating')),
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
};

export const eventApi = {
  list: (status) => get('/events', { status }).then(pick('events')),
  get: (id) => get(`/events/${id}`).then(pick('event')),
  create: (body) => post('/events', body).then(pick('event')),
  update: (id, body) => patch(`/events/${id}`, body).then(pick('event')),
  complete: (id) => post(`/events/${id}/complete`),
  leftovers: (id, body) => post(`/events/${id}/leftovers`, body),
};

export const insightApi = {
  impact: (query) => get('/impact/summary', query),
  fairness: (days) => get('/fairness', { days }),
};

export const adminApi = {
  verifications: (status) => get('/admin/verifications', { status }),
  setOrganisation: (id, status) => patch(`/admin/organisations/${id}/verification`, { status }),
  setRider: (id, status, resetNoShows) => patch(`/admin/volunteers/${id}/verification`, resetNoShows ? { status, resetNoShows } : { status }),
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
