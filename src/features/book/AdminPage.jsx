import React from 'react';

export default function AdminPage({
  users: adminUsers,
  audit: adminAudit,
  loading: adminLoading,
  busy: adminBusy,
  reason: adminReason,
  setReason: setAdminReason,
  onRefresh: loadAdminData,
  onAction: runAdminAction,
}) {
  return <section className="admin-page">
          <header className="admin-page-heading">
            <div><span className="eyebrow">ORTAK ROMAN · YÖNETİM MERKEZİ</span><h1>Topluluğu yönet.</h1><p>Kullanıcı erişimini, paylaşımları ve moderasyon geçmişini buradan yönetebilirsin.</p></div>
            <button type="button" className="button light" onClick={loadAdminData} disabled={adminLoading}>{adminLoading ? 'Yenileniyor…' : '↻ Yenile'}</button>
          </header>
          <div className="admin-summary-grid">
            <article><span>TOPLAM HESAP</span><strong>{adminUsers.length}</strong><small>Kayıtlı yazar</small></article>
            <article><span>AKTİF KISITLAMA</span><strong>{adminUsers.filter(item => item.is_restricted).length}</strong><small>Yazma ve topluluk erişimi kapalı</small></article>
            <article><span>TOPLAM PAYLAŞIM</span><strong>{adminUsers.reduce((sum,item)=>sum+Number(item.posts_count||0),0)}</strong><small>Yazar akışındaki içerik</small></article>
          </div>
          <section className="admin-panel">
            <div className="admin-panel-heading"><div><span className="eyebrow">HESAP VE ERİŞİM</span><h2>Kullanıcılar</h2></div><span>{adminUsers.length} hesap</span></div>
            <label className="admin-reason-field">Yönetim gerekçesi <input value={adminReason} onChange={event=>setAdminReason(event.target.value)} maxLength={500} placeholder="Kısıtlama veya içerik kaldırma gerekçesi…"/></label>
            {adminLoading ? <p className="admin-empty">Kullanıcılar yükleniyor…</p> : <div className="admin-user-list">
              {adminUsers.map(item=><article className="admin-user-card" key={item.id}>
                <div className="admin-user-identity"><span className="admin-user-avatar">{(item.display_name||'Y').slice(0,1).toLocaleUpperCase('tr-TR')}</span><div><strong>{item.display_name}</strong><small>{item.email || (item.is_anonymous ? 'Cihaza bağlı anonim hesap' : 'E-posta belirtilmemiş')}</small><small>Katılım: {new Date(item.created_at).toLocaleDateString('tr-TR')} · {item.stories_count} eser · {item.posts_count} paylaşım</small></div></div>
                <div className="admin-user-status">{item.role === 'owner' ? <span className="admin-status-pill owner">Ana yönetici</span> : item.role === 'moderator' ? <span className="admin-status-pill">Moderatör</span> : item.is_restricted ? <span className="admin-status-pill restricted">Kısıtlı</span> : <span className="admin-status-pill active">Aktif</span>}
                  {item.is_restricted && <small>{item.restriction_expires_at ? 'Bitiş: '+new Date(item.restriction_expires_at).toLocaleString('tr-TR') : 'Süresiz kısıtlama'}{item.restriction_reason ? ' · '+item.restriction_reason : ''}</small>}
                </div>
                {item.role === 'writer' && <div className="admin-user-actions">
                  {item.is_restricted ? <button type="button" className="button light" disabled={adminBusy} onClick={()=>runAdminAction('unrestrict_user',{user_id:item.id,reason:adminReason})}>Kısıtlamayı kaldır</button> : <>
                    <button type="button" className="button light" disabled={adminBusy || !adminReason.trim()} onClick={()=>runAdminAction('restrict_user',{user_id:item.id,duration_hours:24,reason:adminReason})}>24 saat kısıtla</button>
                    <button type="button" className="button light" disabled={adminBusy || !adminReason.trim()} onClick={()=>runAdminAction('restrict_user',{user_id:item.id,duration_hours:168,reason:adminReason})}>7 gün</button>
                    <button type="button" className="button light danger-button" disabled={adminBusy || !adminReason.trim()} onClick={()=>runAdminAction('restrict_user',{user_id:item.id,duration_hours:null,reason:adminReason})}>Süresiz</button>
                  </>}
                  <button type="button" className="text-button danger" disabled={adminBusy} onClick={()=>{if(window.confirm(item.display_name+' hesabı kalıcı olarak silinecek. Kişisel profil, akış paylaşımları ve yorumları kaldırılacak. Ortak hikâye metinleri korunacak ve sahiplik sana devredilecek. Devam edilsin mi?'))runAdminAction('delete_user',{user_id:item.id,reason:adminReason});}}>Hesabı sil</button>
                </div>}
              </article>)}
            </div>}
          </section>
          <section className="admin-panel">
            <div className="admin-panel-heading"><div><span className="eyebrow">DENETİM İZİ</span><h2>Son yönetim işlemleri</h2></div><span>Son 30 kayıt</span></div>
            {adminAudit.length ? <div className="admin-audit-list">{adminAudit.map(item=><article key={item.id}><span className="admin-audit-action">{({restrict_user:'Kullanıcı kısıtlandı',unrestrict_user:'Kısıtlama kaldırıldı',delete_post:'Paylaşım kaldırıldı',delete_comment:'Yorum kaldırıldı',delete_user:'Hesap silindi'})[item.action] || item.action}</span><time>{new Date(item.created_at).toLocaleString('tr-TR')}</time><small>{item.reason || 'Gerekçe belirtilmedi'}{item.target_user_id ? ' · '+item.target_user_id.slice(0,8) : ''}</small></article>)}</div> : <p className="admin-empty">Henüz yönetim işlemi kaydedilmedi.</p>}
          </section>
        </section></section>;
}
