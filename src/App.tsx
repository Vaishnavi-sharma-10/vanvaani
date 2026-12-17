/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/AppLayout';
import { AppProvider } from './context/AppContext';
import { CitizenHomePage } from './pages/CitizenHomePage';
import { EvidenceReportsPage } from './pages/EvidenceReportsPage';
import { IncidentDetailPage } from './pages/IncidentDetailPage';
import { IncidentHistoryPage } from './pages/IncidentHistoryPage';
import { RangerCommandPage } from './pages/RangerCommandPage';
import { VoiceReportPage } from './pages/VoiceReportPage';

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <AppLayout>
          <Routes>
            <Route path="/" element={<CitizenHomePage />} />
            <Route path="/report" element={<VoiceReportPage />} />
            <Route path="/ranger" element={<RangerCommandPage />} />
            <Route path="/ranger/incidents/:id" element={<IncidentDetailPage />} />
            <Route path="/reports" element={<EvidenceReportsPage />} />
            <Route path="/history" element={<IncidentHistoryPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AppLayout>
      </BrowserRouter>
    </AppProvider>
  );
}
