import { createBrowserRouter } from 'react-router';
import { HomePage } from '../features/system/HomePage.jsx';
import { NotFoundPage } from '../features/system/NotFoundPage.jsx';

export const router = createBrowserRouter([
  { path: '/', element: <HomePage /> },
  { path: '*', element: <NotFoundPage /> },
]);
