import { Route, Routes } from 'react-router-dom';
import { AppProvider } from './contexts/AppContext';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { ChatbotWidget } from './components/ChatbotWidget';
import { ToastStack } from './components/ToastStack';
import { HomePage } from './pages/HomePage';
import { ExplorePage } from './pages/ExplorePage';
import { ExploreWorldPage } from './pages/ExploreWorldPage';
import { GlobalLocationDetailPage } from './pages/GlobalLocationDetailPage';
import { DestinationDetailPage } from './pages/DestinationDetailPage';
import { PlacesPage } from './pages/PlacesPage';
import { FoodGuidePage } from './pages/FoodGuidePage';
import { RestaurantsPage } from './pages/RestaurantsPage';
import { PlannerPage } from './pages/PlannerPage';
import { MyTripsPage } from './pages/MyTripsPage';
import { BudgetPage } from './pages/BudgetPage';
import { AuthPage } from './pages/AuthPage';
import { AboutPage } from './pages/AboutPage';
import { ContactPage } from './pages/ContactPage';

export default function App() {
  return (
    <AppProvider>
      <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
        <Navbar />
        <main className="flex-1">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/explore" element={<ExplorePage />} />
            <Route path="/explore-world" element={<ExploreWorldPage />} />
            <Route path="/location/:locationId" element={<GlobalLocationDetailPage />} />
            <Route path="/destinations/:slug" element={<DestinationDetailPage />} />
            <Route path="/places" element={<PlacesPage />} />
            <Route path="/food" element={<FoodGuidePage />} />
            <Route path="/restaurants" element={<RestaurantsPage />} />
            <Route path="/planner" element={<PlannerPage />} />
            <Route path="/my-trips" element={<MyTripsPage />} />
            <Route path="/budget" element={<BudgetPage />} />
            <Route path="/auth" element={<AuthPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="*" element={<HomePage />} />
          </Routes>
        </main>
        <Footer />
        <ChatbotWidget />
        <ToastStack />
      </div>
    </AppProvider>
  );
}
