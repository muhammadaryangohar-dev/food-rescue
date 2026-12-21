// Routes. Each signed-in area is guarded by role (and donor type); the API enforces
// the same permissions on every request, so the guard only keeps people on the right pages.
import { Component, Suspense, lazy } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import { basePath } from './lib/routes.js';
import { Button, ErrorState, Loading } from './components/ui/index.jsx';
import PublicLayout from './layouts/PublicLayout.jsx';
import DashboardLayout, { RiderLayout } from './layouts/DashboardLayout.jsx';
import Home from './pages/public/Home.jsx';
import NgoDirectory from './pages/public/NgoDirectory.jsx';
import Partners from './pages/public/Partners.jsx';
import NotFound from './pages/public/NotFound.jsx';
import AuthStage from './pages/auth/AuthStage.jsx';

// Signed-in pages are loaded when first visited, per role
// After a new version is deployed, an open tab still asks for the OLD page files, which no
// longer exist. Reload once to get the new version instead of showing an error.
const RELOADED = 'fr-reloaded-for-update';
const loadPage = (load) => load().then(
  (m) => { sessionStorage.removeItem(RELOADED); return m; },
  (err) => {
    if (!sessionStorage.getItem(RELOADED)) {
      sessionStorage.setItem(RELOADED, '1');
      window.location.reload();
      return new Promise(() => {}); // the page is reloading
    }
    throw err;
  },
);
const from = (load, name) => lazy(() => loadPage(load).then((m) => ({ default: name ? m[name] : m.default })));

const taskDetail = () => import('./pages/shared/TaskDetail.jsx');
const offers = () => import('./pages/shared/Offers.jsx');
const TaskDetail = from(taskDetail);
const OfferList = from(offers, 'OfferList');
const OfferDetail = from(offers, 'OfferDetail');
const Notifications = from(() => import('./pages/shared/Notifications.jsx'));
const Profile = from(() => import('./pages/shared/Profile.jsx'));
const Reports = from(() => import('./pages/shared/Reports.jsx'));
const OrganisationRiders = from(() => import('./pages/shared/OrganisationRiders.jsx'));
const Impact = from(() => import('./pages/shared/Impact.jsx'));

const listings = () => import('./pages/donor/Listings.jsx');
const Listings = from(listings, 'Listings');
const NewListing = from(listings, 'NewListing');
const ListingDetail = from(listings, 'ListingDetail');
const Handovers = from(() => import('./pages/donor/Handovers.jsx'));
const RestaurantOverview = from(() => import('./pages/donor/RestaurantOverview.jsx'));
const Planner = from(() => import('./pages/donor/Planner.jsx'));
const FoodSummary = from(() => import('./pages/donor/FoodSummary.jsx'));
const events = () => import('./pages/donor/Events.jsx');
const CatererOverview = from(events, 'CatererOverview');
const Events = from(events, 'Events');
const EventForm = from(events, 'EventForm');
const EventDetail = from(events, 'EventDetail');

const ngo = () => import('./pages/ngo/NgoPages.jsx');
const [NgoOverview, Discover, FoodDetail, Requests, NewRequest, RequestDetail, Deliveries, RiderPayouts, RegisteredRestaurants] =
  ['NgoOverview', 'Discover', 'FoodDetail', 'Requests', 'NewRequest', 'RequestDetail', 'Deliveries', 'RiderPayouts', 'RegisteredRestaurants'].map((n) => from(ngo, n));

const rider = () => import('./pages/volunteer/RiderPages.jsx');
const [RiderHome, AvailableTasks, MyTasks, RiderOrganisations, RiderRecord] =
  ['RiderHome', 'AvailableTasks', 'MyTasks', 'RiderOrganisations', 'RiderRecord'].map((n) => from(rider, n));
const Earnings = from(() => import('./pages/volunteer/Earnings.jsx'));

const ops = () => import('./pages/admin/Operations.jsx');
const [AdminOverview, Approvals, Monitoring, AdminReports] = ['AdminOverview', 'Approvals', 'Monitoring', 'AdminReports'].map((n) => from(ops, n));
const platform = () => import('./pages/admin/Platform.jsx');
const [Users, Categories, Matching, ReliabilityPage, SettingsPage, DemoTools] =
  ['Users', 'Categories', 'Matching', 'ReliabilityPage', 'SettingsPage', 'DemoTools'].map((n) => from(platform, n));

class ErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto max-w-lg p-6">
        <ErrorState error={{ message: 'This page ran into a problem. Reload to try again.' }} onRetry={() => window.location.reload()} />
      </div>
    );
  }
}

function SessionGate({ children }) {
  const { status, error, refresh, logout } = useAuth();
  if (status === 'loading') return <Loading spinner label="Opening FoodRescue" className="min-h-dvh" />;
  if (status === 'error') {
    return (
      <div className="mx-auto max-w-lg px-4 py-20">
        <ErrorState error={error} onRetry={refresh} />
        <Button variant="quiet" className="mt-4 w-full" onClick={logout}>Log out and browse the site</Button>
      </div>
    );
  }
  return children;
}

/** Only the matching role (and donor type) may see an area; others go to their own. */
function Guard({ area }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (basePath(user) !== `/${area}`) return <Navigate to={basePath(user)} replace />;
  return (
    <Suspense fallback={<Loading />}>
      <Outlet />
    </Suspense>
  );
}

const lazyPage = (element) => <Suspense fallback={<Loading />}>{element}</Suspense>;

/** Pages every signed-in role has. */
const common = () => [
  <Route key="n" path="notifications" element={lazyPage(<Notifications />)} />,
  <Route key="p" path="profile" element={lazyPage(<Profile />)} />,
  <Route key="r" path="reports" element={lazyPage(<Reports />)} />,
  <Route key="t" path="tasks/:id" element={lazyPage(<TaskDetail />)} />,
];

const donorShared = () => [
  <Route key="l" path="listings" element={lazyPage(<Listings />)} />,
  <Route key="ln" path="listings/new" element={lazyPage(<NewListing />)} />,
  <Route key="ld" path="listings/:id" element={lazyPage(<ListingDetail />)} />,
  <Route key="o" path="offers" element={lazyPage(<OfferList />)} />,
  <Route key="od" path="offers/:id" element={lazyPage(<OfferDetail />)} />,
  <Route key="h" path="handovers" element={lazyPage(<Handovers />)} />,
  <Route key="i" path="impact" element={lazyPage(<Impact />)} />,
];

function Area({ area, layout, children }) {
  return (
    <Route path={`/${area}`} element={<Guard area={area} />}>
      <Route element={layout}>
        {children}
        <Route path="*" element={<NotFound home={`/${area}`} />} />
      </Route>
    </Route>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SessionGate>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route index element={<Home />} />
            <Route path="/ngos" element={<NgoDirectory />} />
            <Route path="/partners" element={<Partners />} />
            <Route path="*" element={<NotFound />} />
          </Route>
          {/* One shared element for both addresses, so switching between them animates */}
          <Route element={<AuthStage />}>
            <Route path="/login" element={null} />
            <Route path="/register" element={null} />
          </Route>

          {Area({
            area: 'restaurant',
            layout: <DashboardLayout area="restaurant" />,
            children: [
              <Route key="home" index element={lazyPage(<RestaurantOverview />)} />,
              <Route key="pl" path="planner" element={lazyPage(<Planner />)} />,
              <Route key="fs" path="food-summary" element={lazyPage(<FoodSummary />)} />,
              ...donorShared(),
              ...common(),
            ],
          })}
          {Area({
            area: 'caterer',
            layout: <DashboardLayout area="caterer" />,
            children: [
              <Route key="home" index element={lazyPage(<CatererOverview />)} />,
              <Route key="ev" path="events" element={lazyPage(<Events />)} />,
              <Route key="evn" path="events/new" element={lazyPage(<EventForm />)} />,
              <Route key="evd" path="events/:id" element={lazyPage(<EventDetail />)} />,
              <Route key="eve" path="events/:id/edit" element={lazyPage(<EventForm />)} />,
              ...donorShared(),
              ...common(),
            ],
          })}
          {Area({
            area: 'ngo',
            layout: <DashboardLayout area="ngo" />,
            children: [
              <Route key="home" index element={lazyPage(<NgoOverview />)} />,
              <Route key="f" path="food" element={lazyPage(<Discover />)} />,
              <Route key="fd" path="food/:id" element={lazyPage(<FoodDetail />)} />,
              <Route key="rq" path="requests" element={lazyPage(<Requests />)} />,
              <Route key="rqn" path="requests/new" element={lazyPage(<NewRequest />)} />,
              <Route key="rqd" path="requests/:id" element={lazyPage(<RequestDetail />)} />,
              <Route key="o" path="offers" element={lazyPage(<OfferList />)} />,
              <Route key="od" path="offers/:id" element={lazyPage(<OfferDetail />)} />,
              <Route key="d" path="deliveries" element={lazyPage(<Deliveries />)} />,
              <Route key="ri" path="riders" element={lazyPage(<OrganisationRiders />)} />,
              <Route key="pay" path="payouts" element={lazyPage(<RiderPayouts />)} />,
              <Route key="rs" path="restaurants" element={lazyPage(<RegisteredRestaurants />)} />,
              <Route key="i" path="impact" element={lazyPage(<Impact />)} />,
              ...common(),
            ],
          })}
          {Area({
            area: 'rider',
            layout: <RiderLayout />,
            children: [
              <Route key="home" index element={lazyPage(<RiderHome />)} />,
              <Route key="a" path="available" element={lazyPage(<AvailableTasks />)} />,
              <Route key="m" path="tasks" element={lazyPage(<MyTasks />)} />,
              <Route key="o" path="organisations" element={lazyPage(<RiderOrganisations />)} />,
              <Route key="rc" path="record" element={lazyPage(<RiderRecord />)} />,
              <Route key="e" path="earnings" element={lazyPage(<Earnings />)} />,
              ...common(),
            ],
          })}
          {Area({
            area: 'admin',
            layout: <DashboardLayout area="admin" />,
            children: [
              <Route key="home" index element={lazyPage(<AdminOverview />)} />,
              <Route key="a" path="approvals" element={lazyPage(<Approvals />)} />,
              <Route key="u" path="users" element={lazyPage(<Users />)} />,
              <Route key="m" path="monitoring" element={lazyPage(<Monitoring />)} />,
              <Route key="ld" path="listings/:id" element={lazyPage(<ListingDetail />)} />,
              <Route key="rqd" path="requests/:id" element={lazyPage(<RequestDetail />)} />,
              <Route key="od" path="offers/:id" element={lazyPage(<OfferDetail />)} />,
              <Route key="c" path="categories" element={lazyPage(<Categories />)} />,
              <Route key="mt" path="matching" element={lazyPage(<Matching />)} />,
              <Route key="i" path="impact" element={lazyPage(<Impact />)} />,
              <Route key="rl" path="reliability" element={lazyPage(<ReliabilityPage />)} />,
              <Route key="s" path="settings" element={lazyPage(<SettingsPage />)} />,
              <Route key="d" path="demo" element={lazyPage(<DemoTools />)} />,
              // Admins resolve reports instead of only listing their own
              <Route key="rep" path="reports" element={lazyPage(<AdminReports />)} />,
              ...common().filter((r) => r.props.path !== 'reports'),
            ],
          })}
        </Routes>
      </SessionGate>
    </ErrorBoundary>
  );
}
