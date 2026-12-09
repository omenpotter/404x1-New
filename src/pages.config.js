/**
 * pages.config.js - Page routing configuration
 * 
 * This file is AUTO-GENERATED. Do not add imports or modify PAGES manually.
 * Pages are auto-registered when you create files in the ./pages/ folder.
 * 
 * THE ONLY EDITABLE VALUE: mainPage
 * This controls which page is the landing page (shown when users visit the app).
 * 
 * Example file structure:
 * 
 *   import HomePage from './pages/HomePage';
 *   import Dashboard from './pages/Dashboard';
 *   import Settings from './pages/Settings';
 *   
 *   export const PAGES = {
 *       "HomePage": HomePage,
 *       "Dashboard": Dashboard,
 *       "Settings": Settings,
 *   }
 *   
 *   export const pagesConfig = {
 *       mainPage: "HomePage",
 *       Pages: PAGES,
 *   };
 * 
 * Example with Layout (wraps all pages):
 *
 *   import Home from './pages/Home';
 *   import Settings from './pages/Settings';
 *   import __Layout from './Layout.jsx';
 *
 *   export const PAGES = {
 *       "Home": Home,
 *       "Settings": Settings,
 *   }
 *
 *   export const pagesConfig = {
 *       mainPage: "Home",
 *       Pages: PAGES,
 *       Layout: __Layout,
 *   };
 *
 * To change the main page from HomePage to Dashboard, use find_replace:
 *   Old: mainPage: "HomePage",
 *   New: mainPage: "Dashboard",
 *
 * The mainPage value must match a key in the PAGES object exactly.
 */
import { lazy } from 'react';
// Every page except the landing page is a separate chunk (route-level code splitting; <Suspense> is in App.jsx).
// If the platform regenerates this file with static imports the app still works; only the entry bundle grows.
const Chat = lazy(() => import('./pages/Chat'));
const Docs = lazy(() => import('./pages/Docs'));
import Home from './pages/Home';
const Leaderboard = lazy(() => import('./pages/Leaderboard'));
const Messages = lazy(() => import('./pages/Messages'));
const ModPanel = lazy(() => import('./pages/ModPanel'));
const ModerationLogs = lazy(() => import('./pages/ModerationLogs'));
const Profile = lazy(() => import('./pages/Profile'));
import __Layout from './Layout.jsx';


export const PAGES = {
    "Chat": Chat,
    "Docs": Docs,
    "Home": Home,
    "Leaderboard": Leaderboard,
    "Messages": Messages,
    "ModPanel": ModPanel,
    "ModerationLogs": ModerationLogs,
    "Profile": Profile,
}

export const pagesConfig = {
    mainPage: "Home",
    Pages: PAGES,
    Layout: __Layout,
};