import { useState, useEffect } from 'react';
import { Network, Activity } from 'lucide-react';
import Dashboard from './components/Dashboard';
import Login from './components/Login';
import './index.css';

function App() {
  const [token, setToken] = useState(localStorage.getItem('flowlens_token'));

  if (!token) {
    return <Login onLogin={setToken} />;
  }

  return (
    <div className="dashboard-container">
      <header className="header" style={{ display: 'none' }}>
      </header>
      <main>
        <Dashboard token={token} onLogout={() => { setToken(null); localStorage.removeItem('flowlens_token'); }} />
      </main>
    </div>
  );
}

export default App;
