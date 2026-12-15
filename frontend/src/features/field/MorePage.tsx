import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { signOut } from '../../app/session';
import { LightControl } from '../../ui/ground/LightControl';
import { Inbox, useUnread } from '../../ui/Inbox';
import { OfflineMapControl } from './OfflineMap';

/** The fifth tab for range officers (derived, not drawn): the places that are not on the bar. */
export function MorePage() {
  const navigate = useNavigate();
  const unread = useUnread();
  const [open, setOpen] = useState(false);
  return (
    <div className="mx-auto max-w-xl">
      <section className="blk" style={{ padding: 0 }}>
        <ul className="rows" style={{ margin: 0 }}>
          <li><Link to="/field/notices" className="row"><span className="nm">Notices</span><span /><span className="rt" /></Link></li>
          <li><button type="button" className="row" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} onClick={() => setOpen(true)}><span className="nm">Notifications</span><span />{unread > 0 ? <span className="ct" aria-hidden="true">{unread}</span> : <span />}</button></li>
          <li><Link to="/field/me" className="row"><span className="nm">My account</span><span /><span className="rt" /></Link></li>
        </ul>
      </section>
      <section className="blk"><OfflineMapControl /></section>
      <section className="blk"><h3>Light</h3><LightControl /></section>
      <section className="blk"><button type="button" className="btn" onClick={() => void signOut().then(() => navigate('/', { replace: true }))}>Sign out</button></section>
      <Inbox role="field" open={open} onOpenChange={setOpen} />
    </div>
  );
}
