import { useState, useEffect } from 'react';
import { supabase } from './supabase';

function App() {
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoginMode, setIsLoginMode] = useState(true);
  const [authMsg, setAuthMsg] = useState('');

  const [tasks, setTasks] = useState([]); 
  const [logs, setLogs] = useState([]);
  const [inputText, setInputText] = useState('');
  const [dailyReport, setDailyReport] = useState(null); 
  
  const [currentView, setCurrentView] = useState('kanban'); 
  const [myUserId, setMyUserId] = useState(null);
  const [viewingUserId, setViewingUserId] = useState(null); 
  
  const [supervisees, setSupervisees] = useState([]); 
  const [bindId, setBindId] = useState(''); 
  const [commentInput, setCommentInput] = useState({}); 

  // 🌟 新增：用来在网页里存储从云端下载的“题库”
  const [rewardsLib, setRewardsLib] = useState([]);
  const [punishmentsLib, setPunishmentsLib] = useState([]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session) initData(session.user.id);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session) initData(session.user.id);
    });
    return () => subscription.unsubscribe();
  }, []);

  const initData = async (userId) => {
    setMyUserId(userId);
    setViewingUserId(userId); 
    fetchUserData(userId);
    fetchSupervisees(userId);
    
    // 🌟 网页刚启动时，顺便去云端把你的“奖励库”和“惩罚库”下载下来
    const { data: rData } = await supabase.from('rewards_library').select('*');
    if (rData) setRewardsLib(rData);
    const { data: pData } = await supabase.from('punishments_library').select('*');
    if (pData) setPunishmentsLib(pData);
  };

  const fetchUserData = async (targetUserId) => {
    const { data: taskData } = await supabase.from('tasks').select('*').eq('user_id', targetUserId).order('id', { ascending: true });
    if (taskData) setTasks(taskData);
    const { data: logData } = await supabase.from('daily_logs').select('*').eq('user_id', targetUserId).order('created_at', { ascending: false });
    if (logData) setLogs(logData);
  };

  const fetchSupervisees = async (userId) => {
    const { data } = await supabase.from('supervisions').select('supervised_id').eq('supervisor_id', userId);
    if (data) setSupervisees(data.map(d => d.supervised_id));
  };

  const handleSignUp = async () => { setAuthMsg('注册中...'); const { error } = await supabase.auth.signUp({ email, password }); if (error) setAuthMsg(error.message); else setAuthMsg('注册成功！'); };
  const handleSignIn = async () => { setAuthMsg('登录中...'); const { error } = await supabase.auth.signInWithPassword({ email, password }); if (error) setAuthMsg('账号或密码错误！'); else setAuthMsg(''); };
  const handleSignOut = async () => { await supabase.auth.signOut(); setTasks([]); setLogs([]); setSupervisees([]); };

  const handleBindSupervisee = async () => {
    if (!bindId.trim()) return;
    if (bindId === myUserId) return alert("不能监督自己哦！");
    const { error } = await supabase.from('supervisions').insert([{ supervisor_id: myUserId, supervised_id: bindId }]);
    if (error) alert("绑定失败，请检查ID格式！");
    else { alert("绑定成功！"); fetchSupervisees(myUserId); setBindId(''); }
  };

  const switchTargetUser = (targetId) => {
    setViewingUserId(targetId);
    fetchUserData(targetId);
    setCurrentView('kanban'); 
  };

  const handleAddTask = async () => {
    if (!inputText.trim() || viewingUserId !== myUserId) return; 
    const { data, error } = await supabase.from('tasks').insert([{ text: inputText, status: 'todo', user_id: myUserId }]).select();
    if (!error && data) { setTasks([...tasks, data[0]]); setInputText(''); }
  };
  const handleMoveTask = async (taskId, newStatus) => {
    if (viewingUserId !== myUserId) return; 
    setTasks(tasks.map(t => t.id === taskId ? { ...t, status: newStatus } : t));
    await supabase.from('tasks').update({ status: newStatus }).eq('id', taskId);
  };
  const handleDeleteTask = async (taskId) => {
    if (viewingUserId !== myUserId) return; 
    setTasks(tasks.filter(t => t.id !== taskId));
    await supabase.from('tasks').delete().eq('id', taskId);
  };

  // 🌟 从云端题库中“抽卡”的核心逻辑
  const handleEndDay = async () => {
    if (viewingUserId !== myUserId) return; 
    
    const total = tasks.length;
    const doneCount = tasks.filter(t => t.status === 'done').length;
    const missedCount = total - doneCount; 
    const rate = total === 0 ? 0 : Math.round((doneCount / total) * 100);
    
    let report = { rate, summary: '', reward: '' };
    let finalRewardText = '';

    if (total === 0) {
      report.summary = '今天完全没有添加任何任务哦。';
      finalRewardText = '💡 提示：明天记得提前规划好任务大纲！';
    } else if (rate >= 60) {
      report.summary = rate === 100 ? '神仙下凡！你居然完成了所有计划！' : `表现不错，成功干掉了 ${doneCount} 个任务！`;
      
      // 🎲 从云端奖励库抽卡
      const tier = rate === 100 ? 'perfect' : 'good';
      const pool = rewardsLib.filter(r => r.tier === tier);
      if (pool.length > 0) {
        const chosen = pool[Math.floor(Math.random() * pool.length)].content;
        // 把文案里的 {done} 替换成真实的完成数量
        finalRewardText = chosen.replace(/{done}/g, doneCount);
      } else {
        finalRewardText = '🎉 继续保持！';
      }
    } else {
      report.summary = `今天有点不在状态，遗留了 ${missedCount} 个任务没做。`;
      
      // 🎲 从云端惩罚库抽卡
      let tier = 'heavy';
      if (rate >= 40) tier = 'light';
      else if (rate >= 1) tier = 'medium';
      
      // 取出对应等级的惩罚，再加上“算术连击(math)”的惩罚混合起来抽签
      const pool = punishmentsLib.filter(p => p.tier === tier || p.tier === 'math');
      if (pool.length > 0) {
        const chosen = pool[Math.floor(Math.random() * pool.length)].content;
        // 🌟 魔法替换：把文案里的占位符换成数学计算结果
        finalRewardText = chosen
          .replace(/{missed}/g, missedCount)
          .replace(/{math15}/g, missedCount * 15)
          .replace(/{math3}/g, missedCount * 3);
      } else {
        finalRewardText = '⚠️ 惩罚：自行面壁思过！';
      }
    }
    
    report.reward = finalRewardText;
    setDailyReport(report);
    
    if (total > 0) {
      const { data, error } = await supabase.from('daily_logs').insert([{ rate: report.rate, summary: report.summary, reward: report.reward, user_id: myUserId }]).select();
      if (!error && data) setLogs([data[0], ...logs]);
    }
  };

  const updateLogStatus = async (logId, fieldName, newStatus) => {
    setLogs(logs.map(l => l.id === logId ? { ...l, [fieldName]: newStatus } : l));
    await supabase.from('daily_logs').update({ [fieldName]: newStatus }).eq('id', logId);
  };

  const saveSupervisorComment = async (logId) => {
    const comment = commentInput[logId] || '';
    if (!comment.trim()) return;
    setLogs(logs.map(l => l.id === logId ? { ...l, supervisor_comment: comment, additional_punishment_status: 'pending' } : l));
    await supabase.from('daily_logs').update({ supervisor_comment: comment, additional_punishment_status: 'pending' }).eq('id', logId);
    alert("加罚指令已发送！对方需完成并提交申请。");
  };

  // === 渲染界面 ===
  if (!session) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', backgroundColor: '#f0f2f5', fontFamily: 'sans-serif' }}>
        <div style={{ backgroundColor: 'white', padding: '40px', borderRadius: '10px', boxShadow: '0 4px 12px rgba(0,0,0,0.1)', width: '350px', textAlign: 'center' }}>
          <h1 style={{ color: '#1677ff', marginBottom: '10px' }}>🎯 效能看板</h1>
          <p style={{ color: '#888', marginBottom: '30px' }}>请先{isLoginMode ? '登录' : '注册'}你的云端账号</p>
          <input type="email" placeholder="邮箱" value={email} onChange={e => setEmail(e.target.value)} style={{ width: '100%', padding: '12px', marginBottom: '15px', border: '1px solid #ddd', borderRadius: '5px' }} />
          <input type="password" placeholder="密码" value={password} onChange={e => setPassword(e.target.value)} style={{ width: '100%', padding: '12px', marginBottom: '20px', border: '1px solid #ddd', borderRadius: '5px' }} />
          {authMsg && <p style={{ color: '#ff4d4f', fontSize: '14px', marginBottom: '15px' }}>{authMsg}</p>}
          <button onClick={isLoginMode ? handleSignIn : handleSignUp} style={{ width: '100%', padding: '12px', backgroundColor: '#1677ff', color: 'white', border: 'none', borderRadius: '5px', fontSize: '16px', cursor: 'pointer', fontWeight: 'bold' }}>{isLoginMode ? '登 录' : '注 册'}</button>
          <p style={{ marginTop: '20px', fontSize: '14px', color: '#666' }}>{isLoginMode ? '还没有账号？' : '已有账号？'} <span onClick={() => { setIsLoginMode(!isLoginMode); setAuthMsg(''); }} style={{ color: '#1677ff', cursor: 'pointer', fontWeight: 'bold' }}>{isLoginMode ? '点击注册' : '点击登录'}</span></p>
        </div>
      </div>
    );
  }

  const isViewingOther = viewingUserId !== myUserId;

  return (
    <div style={{ backgroundColor: '#f0f2f5', minHeight: '100vh', fontFamily: 'sans-serif', color: '#333' }}>
      <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '40px 20px' }}>
        
        {/* 导航栏 */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '30px', backgroundColor: '#fff', padding: '20px 30px', borderRadius: '12px', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}>
          <div>
            <h1 style={{ margin: 0, color: isViewingOther ? '#faad14' : '#1677ff', fontSize: '24px' }}>
              {isViewingOther ? '👁️ 正在监督模式' : '☁️ 个人效能管理系统'}
            </h1>
            <p style={{ margin: '5px 0 0 0', fontSize: '12px', color: '#888' }}>我的身份码：<strong>{myUserId}</strong></p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
            <div>
              <button onClick={() => setCurrentView('kanban')} style={{ marginRight: '10px', padding: '8px 15px', backgroundColor: currentView === 'kanban' ? '#1677ff' : '#e6f4ff', color: currentView === 'kanban' ? '#fff' : '#1677ff', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold' }}>📋 看板</button>
              <button onClick={() => setCurrentView('stats')} style={{ marginRight: '10px', padding: '8px 15px', backgroundColor: currentView === 'stats' ? '#1677ff' : '#e6f4ff', color: currentView === 'stats' ? '#fff' : '#1677ff', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold' }}>📊 统计与审批</button>
              <button onClick={() => setCurrentView('supervise')} style={{ padding: '8px 15px', backgroundColor: currentView === 'supervise' ? '#722ed1' : '#f9f0ff', color: currentView === 'supervise' ? '#fff' : '#722ed1', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold' }}>👁️ 监督中心</button>
            </div>
            <div style={{ borderLeft: '1px solid #ddd', paddingLeft: '15px', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '14px', color: '#666' }}>👤 {session.user.email}</span>
              <button onClick={handleSignOut} style={{ padding: '6px 12px', backgroundColor: '#ff4d4f', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer', fontSize: '12px' }}>退出</button>
            </div>
          </div>
        </div>

        {/* 👁️ 监督中心视图 */}
        {currentView === 'supervise' && (
          <div style={{ backgroundColor: '#fff', padding: '40px', borderRadius: '12px', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', minHeight: '500px' }}>
            <h2 style={{ borderBottom: '2px solid #f0f0f0', paddingBottom: '15px', color: '#722ed1' }}>🔗 建立监督契约</h2>
            <div style={{ display: 'flex', gap: '10px', marginBottom: '40px', maxWidth: '500px' }}>
              <input type="text" placeholder="输入被监督人的身份码 (UUID)..." value={bindId} onChange={e => setBindId(e.target.value)} style={{ flex: 1, padding: '10px', border: '1px solid #ddd', borderRadius: '6px' }} />
              <button onClick={handleBindSupervisee} style={{ padding: '10px 20px', backgroundColor: '#722ed1', color: 'white', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' }}>绑定</button>
            </div>
            <h3>👥 我监督的人 ({supervisees.length}人)</h3>
            <div style={{ display: 'flex', gap: '15px', flexWrap: 'wrap' }}>
              <div onClick={() => switchTargetUser(myUserId)} style={{ padding: '20px', border: isViewingOther ? '1px solid #ddd' : '2px solid #1677ff', borderRadius: '10px', cursor: 'pointer', backgroundColor: isViewingOther ? '#fafafa' : '#e6f4ff', width: '200px', textAlign: 'center' }}>
                <div style={{ fontSize: '24px', marginBottom: '10px' }}>🏠</div><strong>回到我自己</strong>
              </div>
              {supervisees.map((id, index) => (
                <div key={id} onClick={() => switchTargetUser(id)} style={{ padding: '20px', border: viewingUserId === id ? '2px solid #faad14' : '1px solid #ddd', borderRadius: '10px', cursor: 'pointer', backgroundColor: viewingUserId === id ? '#fffbe6' : '#fff', width: '200px', textAlign: 'center' }}>
                  <div style={{ fontSize: '24px', marginBottom: '10px' }}>👤</div><strong>被监督者 {index + 1}</strong>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 📊 统计与惩罚审批流视图 */}
        {currentView === 'stats' && (
          <div style={{ backgroundColor: '#fff', padding: '40px', borderRadius: '12px', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', minHeight: '500px' }}>
            <h2 style={{ borderBottom: '2px solid #f0f0f0', paddingBottom: '15px' }}>🏆 历史足迹与审批大厅</h2>
            <div style={{ marginTop: '20px' }}>
              {logs.length === 0 ? <p style={{ color: '#888' }}>暂无历史记录。</p> : logs.map((log) => (
                <div key={log.id} style={{ padding: '20px', backgroundColor: '#f9fafb', marginBottom: '20px', borderRadius: '8px', borderLeft: `6px solid ${log.rate >= 60 ? '#52c41a' : '#ff4d4f'}` }}>
                  
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
                    <div>
                      <p style={{ margin: '0 0 5px 0', fontSize: '14px', color: '#888' }}>{new Date(log.created_at).toLocaleString()}</p>
                      <p style={{ margin: 0, fontSize: '16px', fontWeight: 'bold' }}>{log.summary}</p>
                    </div>
                    <div style={{ textAlign: 'center' }}><span style={{ fontSize: '24px', fontWeight: 'bold', color: log.rate >= 60 ? '#52c41a' : '#ff4d4f' }}>{log.rate}%</span></div>
                  </div>
                  
                  {log.rate < 60 && (
                    <div style={{ backgroundColor: '#fff1f0', padding: '20px', borderRadius: '8px', border: '1px solid #ffa39e' }}>
                      <p style={{ margin: '0 0 15px 0', fontWeight: 'bold', color: '#cf1322', fontSize: '16px' }}>{log.reward}</p>
                      
                      <div style={{ marginBottom: '15px', paddingBottom: '15px', borderBottom: '1px dashed #ffa39e', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                           <span style={{ fontSize: '14px', fontWeight: 'bold', color: log.punishment_status === 'completed' ? '#52c41a' : (log.punishment_status === 'applied' ? '#faad14' : '#cf1322') }}>
                             【基础惩罚】状态: {log.punishment_status === 'completed' ? '✅ 已核销' : (log.punishment_status === 'applied' ? '⏳ 等待Boss审核' : '❌ 尚未执行')}
                           </span>
                        </div>
                        <div>
                          {!isViewingOther && (!log.punishment_status || log.punishment_status === 'pending') && (
                            <button onClick={() => updateLogStatus(log.id, 'punishment_status', 'applied')} style={{ padding: '6px 15px', backgroundColor: '#cf1322', color: 'white', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' }}>提交完成申请</button>
                          )}
                          {isViewingOther && log.punishment_status === 'applied' && (
                            <button onClick={() => updateLogStatus(log.id, 'punishment_status', 'completed')} style={{ padding: '6px 15px', backgroundColor: '#52c41a', color: 'white', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', boxShadow: '0 2px 8px rgba(82,196,26,0.3)' }}>✅ 批准核销</button>
                          )}
                        </div>
                      </div>

                      {log.supervisor_comment && (
                        <div style={{ marginBottom: '15px', padding: '15px', backgroundColor: '#fffbe6', borderLeft: '4px solid #faad14', borderRadius: '4px' }}>
                          <strong style={{ display: 'block', marginBottom: '10px', fontSize: '15px', color: '#d46b08' }}>👁️ Boss 加罚指令：{log.supervisor_comment}</strong>
                          
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontSize: '14px', fontWeight: 'bold', color: log.additional_punishment_status === 'completed' ? '#52c41a' : (log.additional_punishment_status === 'applied' ? '#faad14' : '#cf1322') }}>
                              【加罚执行】状态: {log.additional_punishment_status === 'completed' ? '✅ 加罚已核销' : (log.additional_punishment_status === 'applied' ? '⏳ 等待Boss审核' : '❌ 尚未执行')}
                            </span>
                            
                            {!isViewingOther && (!log.additional_punishment_status || log.additional_punishment_status === 'pending') && (
                              <button onClick={() => updateLogStatus(log.id, 'additional_punishment_status', 'applied')} style={{ padding: '6px 15px', backgroundColor: '#faad14', color: 'white', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' }}>提交加罚完成申请</button>
                            )}
                            {isViewingOther && log.additional_punishment_status === 'applied' && (
                              <button onClick={() => updateLogStatus(log.id, 'additional_punishment_status', 'completed')} style={{ padding: '6px 15px', backgroundColor: '#52c41a', color: 'white', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', boxShadow: '0 2px 8px rgba(82,196,26,0.3)' }}>✅ 批准加罚核销</button>
                            )}
                          </div>
                        </div>
                      )}

                      {isViewingOther && log.additional_punishment_status !== 'completed' && (
                         <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                           <input type="text" placeholder="下达加罚指令 (如: 额外抄写10遍！)" value={commentInput[log.id] !== undefined ? commentInput[log.id] : (log.supervisor_comment || '')} onChange={(e) => setCommentInput({...commentInput, [log.id]: e.target.value})} style={{ flex: 1, padding: '10px', border: '1px solid #ffa39e', borderRadius: '6px', outline: 'none' }} />
                           <button onClick={() => saveSupervisorComment(log.id)} style={{ padding: '10px 20px', backgroundColor: '#cf1322', color: 'white', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' }}>发送 / 更新指令</button>
                         </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 📋 看板视图 */}
        {currentView === 'kanban' && (
          <>
            {!isViewingOther && (
              <div style={{ marginBottom: '30px', display: 'flex', gap: '15px' }}>
                <input type="text" placeholder="在此输入你要做的新任务..." value={inputText} onChange={(e) => setInputText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleAddTask()} style={{ flex: 1, padding: '16px 20px', fontSize: '16px', borderRadius: '10px', border: '1px solid #d9d9d9', outline: 'none' }} />
                <button onClick={handleAddTask} style={{ padding: '0 40px', fontSize: '16px', backgroundColor: '#52c41a', color: 'white', border: 'none', borderRadius: '10px', cursor: 'pointer', fontWeight: 'bold' }}>+ 添加</button>
              </div>
            )}

            <div style={{ display: 'flex', gap: '25px', minHeight: '600px', opacity: isViewingOther ? 0.8 : 1 }}>
              <div style={{ flex: 1, backgroundColor: '#f5f7fa', padding: '20px', borderRadius: '12px', borderTop: '6px solid #ff4d4f' }}>
                <h3 style={{ margin: '0 0 20px 0', fontSize: '18px' }}>📝 待办</h3>
                {tasks.filter(t => t.status === 'todo').map(task => (
                  <div key={task.id} style={{ backgroundColor: 'white', padding: '20px', marginBottom: '15px', borderRadius: '10px', boxShadow: '0 2px 6px rgba(0,0,0,0.06)' }}>
                    <div style={{ marginBottom: '15px', fontSize: '16px' }}>{task.text}</div>
                    {!isViewingOther && <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #f0f0f0', paddingTop: '10px' }}><button onClick={() => handleDeleteTask(task.id)} style={{ color: '#ff4d4f', border: 'none', background: 'none', cursor: 'pointer' }}>删除</button><button onClick={() => handleMoveTask(task.id, 'doing')} style={{ color: '#1677ff', border: 'none', background: 'none', cursor: 'pointer', fontWeight: 'bold' }}>开始做 ➔</button></div>}
                  </div>
                ))}
              </div>

              <div style={{ flex: 1, backgroundColor: '#f5f7fa', padding: '20px', borderRadius: '12px', borderTop: '6px solid #faad14' }}>
                <h3 style={{ margin: '0 0 20px 0', fontSize: '18px' }}>🚀 进行中</h3>
                {tasks.filter(t => t.status === 'doing').map(task => (
                  <div key={task.id} style={{ backgroundColor: 'white', padding: '20px', marginBottom: '15px', borderRadius: '10px', boxShadow: '0 2px 6px rgba(0,0,0,0.06)' }}>
                    <div style={{ marginBottom: '15px', fontSize: '16px' }}>{task.text}</div>
                    {!isViewingOther && <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #f0f0f0', paddingTop: '10px' }}><button onClick={() => handleMoveTask(task.id, 'todo')} style={{ color: '#8c8c8c', border: 'none', background: 'none', cursor: 'pointer' }}>⬅ 撤回</button><button onClick={() => handleMoveTask(task.id, 'done')} style={{ color: '#52c41a', border: 'none', background: 'none', cursor: 'pointer', fontWeight: 'bold' }}>完成啦 ✓</button></div>}
                  </div>
                ))}
              </div>

              <div style={{ flex: 1, backgroundColor: '#f5f7fa', padding: '20px', borderRadius: '12px', borderTop: '6px solid #52c41a' }}>
                <h3 style={{ margin: '0 0 20px 0', fontSize: '18px' }}>✅ 已完成</h3>
                {tasks.filter(t => t.status === 'done').map(task => (
                  <div key={task.id} style={{ backgroundColor: 'white', padding: '20px', marginBottom: '15px', borderRadius: '10px', boxShadow: '0 2px 6px rgba(0,0,0,0.06)', opacity: 0.8 }}>
                    <div style={{ marginBottom: '15px', color: '#8c8c8c', textDecoration: 'line-through', fontSize: '16px' }}>{task.text}</div>
                    {!isViewingOther && <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #f0f0f0', paddingTop: '10px' }}><button onClick={() => handleMoveTask(task.id, 'doing')} style={{ color: '#8c8c8c', border: 'none', background: 'none', cursor: 'pointer' }}>⬅ 重做</button><button onClick={() => handleDeleteTask(task.id)} style={{ color: '#ff4d4f', border: 'none', background: 'none', cursor: 'pointer' }}>删除</button></div>}
                  </div>
                ))}
              </div>
            </div>

            {!isViewingOther && (
              <div style={{ marginTop: '50px', textAlign: 'center' }}>
                <button onClick={handleEndDay} style={{ padding: '18px 50px', fontSize: '20px', backgroundColor: '#722ed1', color: 'white', border: 'none', borderRadius: '40px', cursor: 'pointer', boxShadow: '0 6px 20px rgba(114, 46, 209, 0.4)', fontWeight: 'bold' }}>🌙 结束今天，生成复盘报告</button>
              </div>
            )}
            
            {dailyReport && (
              <div style={{ marginTop: '30px', padding: '40px', backgroundColor: '#f9f0ff', border: '2px dashed #b37feb', borderRadius: '15px', textAlign: 'center' }}>
                <h2 style={{ color: '#722ed1', marginTop: 0, fontSize: '28px' }}>📊 今日复盘报告</h2>
                <p style={{ fontSize: '26px', margin: '20px 0' }}>任务完成率：<strong style={{ fontSize: '36px' }}>{dailyReport.rate}%</strong></p>
                <p style={{ fontSize: '20px', color: '#555', marginBottom: '20px' }}>{dailyReport.summary}</p>
                <h3 style={{ color: dailyReport.rate >= 60 ? '#52c41a' : '#ff4d4f', fontSize: '24px', backgroundColor: '#fff', padding: '15px', borderRadius: '10px', display: 'inline-block' }}>{dailyReport.reward}</h3>
                <div style={{ marginTop: '20px' }}><button onClick={() => setDailyReport(null)} style={{ padding: '10px 30px', fontSize: '16px', backgroundColor: '#fff', border: '1px solid #d9d9d9', borderRadius: '8px', cursor: 'pointer' }}>关闭报告</button></div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export default App