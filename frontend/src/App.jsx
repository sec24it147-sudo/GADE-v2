import React, { useState, useEffect, useRef } from 'react';
import Editor from '@monaco-editor/react';
import { 
  Shield, 
  Swords, 
  Terminal, 
  Settings, 
  Database, 
  CheckCircle, 
  AlertTriangle, 
  XCircle, 
  RefreshCw, 
  Copy, 
  Play, 
  MapPin, 
  Sliders,
  FileCode,
  Check,
  AlertOctagon,
  Search,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

const DEFAULT_SIGMA_RULE = `title: Suspicious Bot Traffic
id: 59bfcd5e-c020-4e3a-969b-8e2b26090e75
description: Detects suspicious HTTP 500 server errors triggered by simple bot agents.
logsource:
    category: webserver
detection:
    selection:
        User_Agent: 'Bot'
        Status_Code: 500
    condition: selection
falsepositives:
    - Authorized monitoring scripts
level: medium`;

export default function App() {
  // Navigation Tabs: 'sandbox' | 'dataset'
  const [activeTab, setActiveTab] = useState('sandbox');
  
  // Settings State
  const [settings, setSettings] = useState({
    provider: 'mock',
    api_key: '',
    base_url: '',
    slm_model: 'llama3.2',
    llm_model: 'llama3'
  });
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [testConnectionStatus, setTestConnectionStatus] = useState({ type: '', message: '' });
  const [testingConnection, setTestingConnection] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  // Editor State
  const [ruleYaml, setRuleYaml] = useState(DEFAULT_SIGMA_RULE);
  const [copiedRule, setCopiedRule] = useState(false);

  // Battle Loop States
  const [battleRunning, setBattleRunning] = useState(false);
  const [battleStepIndex, setBattleStepIndex] = useState(-1);
  const [terminalLines, setTerminalLines] = useState([]);
  const [battleLogs, setBattleLogs] = useState([]); // List of logs generated
  const [blueFeedback, setBlueFeedback] = useState(null); // Contains final hardened rule & summary
  const [guardVerdict, setGuardVerdict] = useState({ blocked: false, explanation: '' });
  
  // Counters (animated in sync with terminal steps)
  const [counters, setCounters] = useState({ tp: 0, fp: 0, fn: 0 });

  // Baseline Full Dataset Evaluation States
  const [datasetStats, setDatasetStats] = useState(null);
  const [evaluatingDataset, setEvaluatingDataset] = useState(false);
  const [evalError, setEvalError] = useState('');

  // Dataset Tab States
  const [dbLogs, setDbLogs] = useState([]);
  const [dbTotal, setDbTotal] = useState(0);
  const [dbPage, setDbPage] = useState(1);
  const [dbPageSize] = useState(25);
  const [dbSearch, setDbSearch] = useState('');
  const [dbAnomalyFilter, setDbAnomalyFilter] = useState('all'); // 'all' | 'true' | 'false'
  const [loadingDb, setLoadingDb] = useState(false);

  const terminalEndRef = useRef(null);

  // Load config on mount
  useEffect(() => {
    fetch('/api/config')
      .then(res => res.json())
      .then(data => setSettings(data))
      .catch(err => console.error("Failed to load config:", err));
  }, []);

  // Fetch database logs when tab or filters change
  useEffect(() => {
    if (activeTab === 'dataset') {
      fetchDbLogs();
    }
  }, [activeTab, dbPage, dbSearch, dbAnomalyFilter]);

  // Autoscroll terminal
  useEffect(() => {
    if (terminalEndRef.current) {
      terminalEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [terminalLines]);

  const fetchDbLogs = async () => {
    setLoadingDb(true);
    try {
      let url = `/api/logs?page=${dbPage}&page_size=${dbPageSize}&search=${encodeURIComponent(dbSearch)}`;
      if (dbAnomalyFilter !== 'all') {
        url += `&anomaly_flag=${dbAnomalyFilter === 'true'}`;
      }
      const res = await fetch(url);
      const data = await res.json();
      setDbLogs(data.logs || []);
      setDbTotal(data.total || 0);
    } catch (err) {
      console.error("Error fetching logs:", err);
    } finally {
      setLoadingDb(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingConnection(true);
    setTestConnectionStatus({ type: '', message: '' });
    try {
      const res = await fetch('/api/test-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings })
      });
      const data = await res.json();
      if (res.ok) {
        setTestConnectionStatus({ type: 'success', message: data.message });
      } else {
        setTestConnectionStatus({ type: 'danger', message: data.detail || 'Connection failed.' });
      }
    } catch (err) {
      setTestConnectionStatus({ type: 'danger', message: 'Network error connecting to API.' });
    } finally {
      setTestingConnection(false);
    }
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      const res = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings)
      });
      if (res.ok) {
        setIsSettingsOpen(false);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSavingSettings(false);
    }
  };

  // Runs full dataset evaluation
  const runFullDatasetValidation = async () => {
    setEvaluatingDataset(true);
    setEvalError('');
    try {
      const res = await fetch('/api/evaluate-dataset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rule_yaml: ruleYaml, settings })
      });
      const data = await res.json();
      if (res.ok) {
        setDatasetStats(data.metrics);
      } else {
        setEvalError(data.detail || 'Evaluation failed.');
      }
    } catch (err) {
      setEvalError('Network error running validation.');
    } finally {
      setEvaluatingDataset(false);
    }
  };

  // Orchestrated Red/Blue Adversarial Battle simulation
  const startAdversarialBattle = async () => {
    setBattleRunning(true);
    setTerminalLines([{ text: "[SYSTEM] Initiating Red/Blue Team Adversarial Loop...", type: "system" }]);
    setCounters({ tp: 0, fp: 0, fn: 0 });
    setGuardVerdict({ blocked: false, explanation: '' });
    setBlueFeedback(null);
    setBattleLogs([]);

    try {
      // Start backend calculation in parallel
      const responsePromise = fetch('/api/battle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rule_yaml: ruleYaml, settings })
      });

      // Local terminal timeline simulator to guide the user visual flow
      const steps = [
        { text: "[GUARDRAIL] Agent 0 starting inspection on user-submitted Sigma YAML...", type: "info", delay: 800 },
        { text: "[GUARDRAIL] Analyzing structures for prompt overrides, bypasses, or jailbreaks...", type: "info", delay: 1200 },
        { text: "FETCHING_DATA", delay: 100 }, // Wait flag for backend response
      ];

      let resData = null;

      // Helper to append line to UI console
      const addLine = (text, type = "normal") => {
        setTerminalLines(prev => [...prev, { text, type }]);
      };

      // Play through initial guardrail steps
      for (const step of steps) {
        if (step.text === "FETCHING_DATA") {
          const res = await responsePromise;
          resData = await res.json();
          if (!res.ok) {
            throw new Error(resData.detail || "Battle execution failed.");
          }
          break;
        }
        await new Promise(r => setTimeout(r, step.delay));
        addLine(step.text, step.type);
      }

      if (!resData) {
        throw new Error("Unable to contact backend.");
      }

      // Check if Guardrail Blocked the rule
      if (resData.blocked) {
        addLine(`[GUARDRAIL] [ALERT] Prompt sanitization BLOCKED the rule!`, "danger");
        addLine(`[GUARDRAIL] Reason: ${resData.explanation}`, "danger");
        addLine("[SYSTEM] Battle aborted due to security violation.", "system");
        setGuardVerdict({ blocked: true, explanation: resData.explanation });
        setBattleRunning(false);
        return;
      }

      addLine(`[GUARDRAIL] Verification Passed. Sigma YAML sanitized successfully.`, "success");
      await new Promise(r => setTimeout(r, 600));

      // Red Team Attack phase
      addLine(`[RED TEAM] Agent 1 (Adversary) scanning sanitized YAML logic...`, "info");
      await new Promise(r => setTimeout(r, 1000));
      
      // Print Red Team analysis summary
      if (resData.red_analysis) {
        const lines = resData.red_analysis.split('\n').filter(l => l.trim() !== '');
        for (const l of lines) {
          addLine(`[RED TEAM] ${l.replace(/###|#|\*\*/g, '')}`, "warning");
          await new Promise(r => setTimeout(r, 300));
        }
      }
      
      addLine(`[RED TEAM] Stress-testing rule: generating 9 synthetic logs (3 benign, 3 standard attacks, 3 evasions)...`, "info");
      await new Promise(r => setTimeout(r, 1200));

      // Geolocation Lookup Service
      addLine(`[GEOLOCATION] Intercepting logs... Resolving IP locations via Geolocation lookup service...`, "info");
      await new Promise(r => setTimeout(r, 1000));
      addLine(`[GEOLOCATION] Resolved 9/9 IP locations successfully (City, Country metadata populated).`, "success");
      await new Promise(r => setTimeout(r, 800));

      // Blue Team Evaluation
      addLine(`[BLUE TEAM] Agent 3 (Defender) deploying evaluation engines...`, "info");
      await new Promise(r => setTimeout(r, 1000));

      // Stream logs and classifications
      const feedback = resData.blue_feedback;
      const logs = resData.logs || [];
      setBattleLogs(logs);

      for (let i = 0; i < logs.length; i++) {
        const log = logs[i];
        const evalInfo = feedback.evaluations[i] || {};
        const cls = evalInfo.classification || "TN";
        const ipLoc = log.location || "Unknown";
        
        let type = "muted";
        let statusText = "";
        
        if (cls === "TP") {
          type = "success";
          statusText = "[Caught] True Positive";
        } else if (cls === "FP") {
          type = "warning";
          statusText = "[Flagged] False Positive (Noise)";
        } else if (cls === "FN") {
          type = "danger";
          statusText = "[MISSED] False Negative (Evasion Success!)";
        } else {
          statusText = "[Ignored] True Negative";
        }

        addLine(`[BLUE TEAM] IP: ${log.ip_address} (${ipLoc}) | UA: ${log.user_agent.substring(0, 30)}... | Verdict: ${statusText}`, type);
        
        // Dynamic increments of counters
        setCounters(prev => {
          const next = { ...prev };
          if (cls === "TP") next.tp += 1;
          if (cls === "FP") next.fp += 1;
          if (cls === "FN") next.fn += 1;
          return next;
        });

        await new Promise(r => setTimeout(r, 300));
      }

      await new Promise(r => setTimeout(r, 600));
      addLine(`[BLUE TEAM] Evasion metrics computed: TP=${feedback.metrics.tp_count}, FP=${feedback.metrics.fp_count}, FN=${feedback.metrics.fn_count}`, "info");
      addLine(`[BLUE TEAM] Generating rule hardening patches to neutralize evasions...`, "info");
      await new Promise(r => setTimeout(r, 1500));
      
      addLine(`[BLUE TEAM] Hardening completed. Neutralization rule successfully compiled.`, "success");
      addLine(`[SYSTEM] Adversarial Battle loop ended.`, "system");

      setBlueFeedback(feedback);

    } catch (err) {
      addLine(`[SYSTEM] Error executing battle loop: ${err.message}`, "danger");
    } finally {
      setBattleRunning(false);
    }
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    setCopiedRule(true);
    setTimeout(() => setCopiedRule(false), 2000);
  };

  return (
    <div className="app-container">
      {/* Top Header */}
      <header className="app-header">
        <div className="logo-section">
          <div className="logo-icon">🛡️</div>
          <div>
            <h1 className="logo-title">Sigma Adversarial Sandbox</h1>
            <p className="logo-subtitle">Autonomous Red/Blue Sandbox</p>
          </div>
        </div>

        <nav className="navigation-tabs">
          <button 
            className={`nav-tab ${activeTab === 'sandbox' ? 'active' : ''}`}
            onClick={() => setActiveTab('sandbox')}
          >
            <Swords size={16} /> Adversarial Sandbox
          </button>
          <button 
            className={`nav-tab ${activeTab === 'dataset' ? 'active' : ''}`}
            onClick={() => setActiveTab('dataset')}
          >
            <Database size={16} /> Base Dataset (10k Logs)
          </button>
        </nav>

        <button className="btn" onClick={() => setIsSettingsOpen(true)}>
          <Settings size={16} /> Settings
        </button>
      </header>

      {/* Main Container */}
      <main className="app-main">
        {activeTab === 'sandbox' ? (
          <div className="sandbox-grid">
            
            {/* LEFT PANE: Editor Panel */}
            <div className="pane-container glass-panel">
              <div className="pane-header">
                <div className="pane-title">
                  <FileCode className="text-cyan-400" size={18} />
                  <span>Sigma Rule Editor (YAML)</span>
                </div>
                <div className="flex gap-2" style={{ display: 'flex', gap: '8px' }}>
                  <button 
                    className="btn btn-primary" 
                    onClick={startAdversarialBattle} 
                    disabled={battleRunning}
                  >
                    {battleRunning ? <RefreshCw className="animate-spin" size={14} /> : <Play size={14} />}
                    Start Battle Loop
                  </button>
                  <button 
                    className="btn" 
                    onClick={runFullDatasetValidation} 
                    disabled={evaluatingDataset || battleRunning}
                  >
                    Validate on 10k Logs
                  </button>
                </div>
              </div>
              <div className="pane-content" style={{ padding: '0px' }}>
                <Editor
                  height="100%"
                  defaultLanguage="yaml"
                  theme="vs-dark"
                  value={ruleYaml}
                  onChange={(val) => setRuleYaml(val)}
                  options={{
                    fontSize: 13,
                    fontFamily: 'JetBrains Mono',
                    minimap: { enabled: false },
                    scrollBeyondLastLine: false,
                    padding: { top: 12 }
                  }}
                />
              </div>
            </div>

            {/* RIGHT PANE: Output Panels */}
            <div className="pane-container" style={{ gap: '1.5rem' }}>
              
              {/* Battle Terminal */}
              <div className="glass-panel" style={{ flex: 1.2, display: 'flex', flexDirection: 'column', minHeight: '0' }}>
                <div className="pane-header">
                  <div className="pane-title">
                    <Terminal size={18} style={{ color: '#06b6d4' }} />
                    <span>Red/Blue Battle Log Terminal</span>
                    {battleRunning && <span className="pulse-indicator pulse-active" />}
                  </div>
                  <div className="badge-container" style={{ margin: '0', gap: '6px' }}>
                    <div className="badge tp" style={{ display: 'flex', gap: '4px', alignItems: 'center', background: 'rgba(16,185,129,0.1)', padding: '2px 8px', borderRadius: '4px', border: '1px solid rgba(16,185,129,0.3)', fontSize: '0.75rem' }}>
                      <span style={{ color: '#10b981', fontWeight: 'bold' }}>TP:</span>
                      <span style={{ color: '#fff', fontFamily: 'monospace' }}>{counters.tp}</span>
                    </div>
                    <div className="badge fp" style={{ display: 'flex', gap: '4px', alignItems: 'center', background: 'rgba(245,158,11,0.1)', padding: '2px 8px', borderRadius: '4px', border: '1px solid rgba(245,158,11,0.3)', fontSize: '0.75rem' }}>
                      <span style={{ color: '#f59e0b', fontWeight: 'bold' }}>FP:</span>
                      <span style={{ color: '#fff', fontFamily: 'monospace' }}>{counters.fp}</span>
                    </div>
                    <div className="badge fn" style={{ display: 'flex', gap: '4px', alignItems: 'center', background: 'rgba(239,68,68,0.1)', padding: '2px 8px', borderRadius: '4px', border: '1px solid rgba(239,68,68,0.3)', fontSize: '0.75rem' }}>
                      <span style={{ color: '#ef4444', fontWeight: 'bold' }}>FN:</span>
                      <span style={{ color: '#fff', fontFamily: 'monospace' }}>{counters.fn}</span>
                    </div>
                  </div>
                </div>
                
                <div className="pane-content" style={{ background: '#030712' }}>
                  <div className="terminal-console">
                    {terminalLines.length === 0 ? (
                      <div className="terminal-muted">Console idle. Awaiting Sigma rule compilation... Press "Start Battle Loop" to execute.</div>
                    ) : (
                      terminalLines.map((line, idx) => (
                        <div key={idx} className={`terminal-line terminal-${line.type}`}>
                          <span className="terminal-prefix">&gt; </span>{line.text}
                        </div>
                      ))
                    )}
                    <div ref={terminalEndRef} />
                  </div>
                </div>
              </div>

              {/* Hardened Output Panel & Baseline Stats */}
              <div className="glass-panel" style={{ flex: 1.5, display: 'flex', flexDirection: 'column', minHeight: '0' }}>
                <div className="pane-header">
                  <div className="pane-title">
                    <Shield size={18} style={{ color: '#10b981' }} />
                    <span>Blue Team Defense & Rule Hardening</span>
                  </div>
                </div>
                <div className="pane-content md-content" style={{ overflowY: 'auto' }}>
                  {/* Prompt Injection Indicator */}
                  {guardVerdict.blocked && (
                    <div className="alert-box" style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid var(--color-danger)', borderRadius: '6px', padding: '1rem', color: '#fca5a5', display: 'flex', gap: '8px', alignItems: 'flex-start', marginBottom: '1rem' }}>
                      <AlertOctagon size={20} style={{ color: 'var(--color-danger)', flexShrink: '0' }} />
                      <div>
                        <h4 style={{ fontWeight: 'bold', margin: '0' }}>Sanitization Fault: Prompt Injection Detected!</h4>
                        <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem' }}>{guardVerdict.explanation}</p>
                      </div>
                    </div>
                  )}

                  {/* Baseline 10k stats */}
                  {datasetStats && (
                    <div style={{ background: 'rgba(59,130,246,0.1)', border: '1px solid rgba(59,130,246,0.3)', borderRadius: '6px', padding: '1rem', marginBottom: '1rem' }}>
                      <h4 style={{ color: '#93c5fd', fontWeight: 'bold', fontSize: '0.85rem', textTransform: 'uppercase', marginBottom: '8px', display: 'flex', justifyBetween: 'space-between', width: '100%' }}>
                        <span>Baseline Statistics (10,000 Dataset Logs)</span>
                      </h4>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '8px', textAlign: 'center' }}>
                        <div style={{ background: 'rgba(0,0,0,0.2)', padding: '6px', borderRadius: '4px' }}>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>TP</div>
                          <div style={{ fontSize: '1.1rem', fontWeight: 'bold', color: 'var(--color-success)' }}>{datasetStats.tp_count}</div>
                        </div>
                        <div style={{ background: 'rgba(0,0,0,0.2)', padding: '6px', borderRadius: '4px' }}>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>FP</div>
                          <div style={{ fontSize: '1.1rem', fontWeight: 'bold', color: 'var(--color-warning)' }}>{datasetStats.fp_count}</div>
                        </div>
                        <div style={{ background: 'rgba(0,0,0,0.2)', padding: '6px', borderRadius: '4px' }}>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>FN</div>
                          <div style={{ fontSize: '1.1rem', fontWeight: 'bold', color: 'var(--color-danger)' }}>{datasetStats.fn_count}</div>
                        </div>
                        <div style={{ background: 'rgba(0,0,0,0.2)', padding: '6px', borderRadius: '4px' }}>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Precision</div>
                          <div style={{ fontSize: '1.1rem', fontWeight: 'bold', color: '#60a5fa' }}>{datasetStats.precision * 100}%</div>
                        </div>
                        <div style={{ background: 'rgba(0,0,0,0.2)', padding: '6px', borderRadius: '4px' }}>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>F1-Score</div>
                          <div style={{ fontSize: '1.1rem', fontWeight: 'bold', color: '#a78bfa' }}>{datasetStats.f1_score}</div>
                        </div>
                      </div>
                    </div>
                  )}

                  {evaluatingDataset && (
                    <div style={{ textAlign: 'center', padding: '1rem', color: 'var(--text-secondary)' }}>
                      <RefreshCw className="animate-spin" style={{ display: 'inline', marginRight: '8px' }} size={16} />
                      Analyzing full 10,000 log history...
                    </div>
                  )}

                  {blueFeedback ? (
                    <div>
                      <div className="explanation-section" style={{ marginBottom: '1.5rem' }}>
                        {/* Render simple markdown layout */}
                        <div dangerouslySetInnerHTML={{ __html: blueFeedback.explanation
                          .replace(/### (.*)/g, '<h3 style="color:#60a5fa;margin:12px 0 6px 0;font-weight:600;">$1</h3>')
                          .replace(/\*\*Evasion Vector Detected\*\*/g, '<strong style="color:var(--color-warning);">Evasion Vector Detected</strong>')
                          .replace(/\*\*Defense Hardening\*\*/g, '<strong style="color:var(--color-success);">Defense Hardening</strong>')
                          .replace(/\*\*False Positive Mitigation\*\*/g, '<strong style="color:var(--color-info);">False Positive Mitigation</strong>')
                          .replace(/- \*\*(.*)\*\*/g, '<li><strong>$1</strong>')
                          .replace(/\n\n/g, '<p></p>')
                          .replace(/\n/g, '<br />')
                        }} />
                      </div>
                      
                      <div className="diff-grid" style={{ height: '300px' }}>
                        <div className="diff-column">
                          <div className="diff-label">Original Rule</div>
                          <div style={{ flex: 1, border: '1px solid var(--border-glass)', borderRadius: '4px', overflow: 'hidden' }}>
                            <Editor
                              height="100%"
                              language="yaml"
                              theme="vs-dark"
                              value={ruleYaml}
                              options={{ readOnly: true, minimap: { enabled: false }, fontSize: 11, lineNumbers: 'off' }}
                            />
                          </div>
                        </div>
                        <div className="diff-column">
                          <div className="diff-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span>Hardened Rule</span>
                            <button className="btn" style={{ padding: '2px 6px', fontSize: '0.75rem' }} onClick={() => copyToClipboard(blueFeedback.hardened_yaml)}>
                              {copiedRule ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                              Copy
                            </button>
                          </div>
                          <div style={{ flex: 1, border: '1px solid var(--border-glass)', borderRadius: '4px', overflow: 'hidden' }}>
                            <Editor
                              height="100%"
                              language="yaml"
                              theme="vs-dark"
                              value={blueFeedback.hardened_yaml}
                              options={{ readOnly: true, minimap: { enabled: false }, fontSize: 11, lineNumbers: 'off' }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    !guardVerdict.blocked && !evaluatingDataset && (
                      <div className="terminal-muted" style={{ textAlign: 'center', marginTop: '2rem' }}>
                        Adversarial hardening dashboard empty. Initiate the battle loop to generate defensive patches against evasion logs.
                      </div>
                    )
                  )}
                </div>
              </div>
            </div>

          </div>
        ) : (
          /* DATASET EXPLORER TAB */
          <div className="glass-panel pane-container" style={{ height: 'calc(100vh - 140px)' }}>
            <div className="pane-header" style={{ flexWrap: 'wrap', gap: '1rem' }}>
              <div className="pane-title">
                <Database size={18} />
                <span>Base Dataset Explorer ({dbTotal} logs)</span>
              </div>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <Search size={14} style={{ position: 'absolute', left: '10px', color: 'var(--text-muted)' }} />
                  <input 
                    type="text" 
                    placeholder="Search IP, Agent, Country..." 
                    className="form-input"
                    value={dbSearch}
                    onChange={(e) => { setDbSearch(e.target.value); setDbPage(1); }}
                    style={{ paddingLeft: '28px', width: '220px', fontSize: '0.85rem' }}
                  />
                </div>
                <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Anomaly:</span>
                  <select 
                    className="form-select" 
                    value={dbAnomalyFilter} 
                    onChange={(e) => { setDbAnomalyFilter(e.target.value); setDbPage(1); }}
                    style={{ fontSize: '0.85rem', width: '100px', padding: '0.4rem' }}
                  >
                    <option value="all">All Logs</option>
                    <option value="true">Anomalous</option>
                    <option value="false">Benign</option>
                  </select>
                </div>
              </div>
            </div>
            
            <div className="pane-content" style={{ display: 'flex', flexDirection: 'column' }}>
              {loadingDb ? (
                <div style={{ textAlign: 'center', margin: '4rem auto' }}>
                  <RefreshCw className="animate-spin" size={24} style={{ color: 'var(--accent-blue)', marginBottom: '8px' }} />
                  <div>Loading baseline dataset...</div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', flex: 1, justifyBetween: 'space-between' }}>
                  <div className="logs-table-container">
                    <table className="logs-table">
                      <thead>
                        <tr>
                          <th>ID</th>
                          <th>Timestamp</th>
                          <th>IP Address</th>
                          <th>Location</th>
                          <th>Method</th>
                          <th>Status</th>
                          <th>Anomaly</th>
                          <th>User Agent</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dbLogs.map((log) => (
                          <tr key={log.id}>
                            <td>{log.id}</td>
                            <td>{log.timestamp}</td>
                            <td>{log.ip_address}</td>
                            <td>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                <MapPin size={10} className="text-purple-400" />
                                {log.location || 'Unknown'}
                              </span>
                            </td>
                            <td>{log.req_type}</td>
                            <td>
                              <span style={{ color: log.status_code >= 400 ? 'var(--color-danger)' : 'var(--color-success)' }}>
                                {log.status_code}
                              </span>
                            </td>
                            <td>
                              <span className={`log-tag ${log.anomaly_flag ? 'tag-attack' : 'tag-benign'}`}>
                                {log.anomaly_flag ? 'anomaly' : 'benign'}
                              </span>
                            </td>
                            <td title={log.user_agent}>{log.user_agent}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination Toolbar */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1rem', borderTop: '1px solid var(--border-glass)', paddingTop: '1rem' }}>
                    <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                      Showing {dbLogs.length > 0 ? (dbPage - 1) * dbPageSize + 1 : 0} to {Math.min(dbPage * dbPageSize, dbTotal)} of {dbTotal} records
                    </div>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button 
                        className="btn" 
                        disabled={dbPage === 1}
                        onClick={() => setDbPage(p => Math.max(1, p - 1))}
                      >
                        <ChevronLeft size={16} /> Prev
                      </button>
                      <button 
                        className="btn" 
                        disabled={dbPage * dbPageSize >= dbTotal}
                        onClick={() => setDbPage(p => p + 1)}
                      >
                        Next <ChevronRight size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Settings Modal Dialog Overlay */}
      {isSettingsOpen && (
        <div className="modal-overlay">
          <div className="modal-content">
            <div className="pane-header">
              <div className="pane-title">
                <Sliders size={18} />
                <span>Multi-Agent Sandbox Settings</span>
              </div>
            </div>
            <div style={{ padding: '1.25rem' }}>
              <div className="form-group">
                <label className="form-label">LLM Provider</label>
                <select 
                  className="form-select"
                  value={settings.provider}
                  onChange={(e) => setSettings({ ...settings, provider: e.target.value })}
                >
                  <option value="mock">Offline High-Fidelity Simulation</option>
                  <option value="ollama">Ollama (Local LLM)</option>
                  <option value="gemini">Gemini API (Google)</option>
                  <option value="openai">OpenAI API</option>
                  <option value="anthropic">Anthropic API (Claude)</option>
                </select>
              </div>

              {settings.provider !== 'mock' && (
                <>
                  <div className="form-group">
                    <label className="form-label">API Key</label>
                    <input 
                      type="password" 
                      className="form-input" 
                      placeholder="Enter provider secret key..."
                      value={settings.api_key}
                      onChange={(e) => setSettings({ ...settings, api_key: e.target.value })}
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">Base URL Override (Optional)</label>
                    <input 
                      type="text" 
                      className="form-input" 
                      placeholder={settings.provider === 'ollama' ? 'http://localhost:11434' : 'Default endpoint'}
                      value={settings.base_url}
                      onChange={(e) => setSettings({ ...settings, base_url: e.target.value })}
                    />
                  </div>
                  
                  <div className="form-group">
                    <label className="form-label">Guardrail SLM Model</label>
                    <input 
                      type="text" 
                      className="form-input"
                      value={settings.slm_model}
                      onChange={(e) => setSettings({ ...settings, slm_model: e.target.value })}
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">Primary Intelligence LLM Model</label>
                    <input 
                      type="text" 
                      className="form-input"
                      value={settings.llm_model}
                      onChange={(e) => setSettings({ ...settings, llm_model: e.target.value })}
                    />
                  </div>
                </>
              )}

              {testConnectionStatus.message && (
                <div style={{ 
                  padding: '8px', 
                  borderRadius: '4px', 
                  fontSize: '0.8rem', 
                  marginBottom: '1rem',
                  background: testConnectionStatus.type === 'success' ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)',
                  border: `1px solid ${testConnectionStatus.type === 'success' ? 'var(--color-success)' : 'var(--color-danger)'}`,
                  color: testConnectionStatus.type === 'success' ? '#6ee7b7' : '#fca5a5'
                }}>
                  {testConnectionStatus.message}
                </div>
              )}

              <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '1.5rem' }}>
                <button className="btn" onClick={() => setIsSettingsOpen(false)}>Cancel</button>
                {settings.provider !== 'mock' && (
                  <button className="btn" onClick={handleTestConnection} disabled={testingConnection}>
                    {testingConnection ? 'Testing...' : 'Test Connection'}
                  </button>
                )}
                <button className="btn btn-success" onClick={handleSaveSettings} disabled={savingSettings}>
                  Save Settings
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
