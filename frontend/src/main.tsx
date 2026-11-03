import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { Store } from './state/store';
import './styles/tokens.css';
import './styles/app.css';
import './styles/experience.css';
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><BrowserRouter><Store><App/></Store></BrowserRouter></React.StrictMode>);
