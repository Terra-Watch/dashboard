import * as Tabs from '@radix-ui/react-tabs';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMyCommunity } from '../../lib/community';
import { ChatTab } from './community/ChatTab';
import { DiscussionTab } from './community/DiscussionTab';
import { NoticesTab } from './community/NoticesTab';
import { Blk, Doc, Note, Panel } from './parts';

export function CommunityPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState('discussion');
  const mine = useMyCommunity();
  const community = mine.data?.community ?? null;
  const spaces = community ? [['discussion', t('citizen.community.discussion', 'Discussion')], ['chat', t('citizen.community.chat', 'Chat')], ['notices', t('citizen.community.notices', 'Official notices')]] : [['notices', t('citizen.community.notices', 'Official notices')]];
  return (
    <Doc>
      <Panel>
        <Blk>
          <p>{t('citizen.v2.community_sub', 'Ask a question, share a local tip, help a neighbour. Official notices are on Home and Near me.')}</p>
          {community && <p style={{ marginTop: 10 }}><b>{community.name}</b><span className="cz-lim" style={{ display: 'block' }}>{community.forest_name} · {community.area}</span></p>}
        </Blk>
        {mine.isSuccess && !community && <Blk><Note>{t('citizen.community.none', 'You are not part of a forest community yet. You join the one around a forest when you send a report from near it.')}</Note></Blk>}
        <Blk><Note>{t('citizen.community.rule', 'Posts here never notify responders. Seeing a fire? Use Report.')}</Note></Blk>
      </Panel>
      <Tabs.Root value={community ? tab : 'notices'} onValueChange={setTab}>
        <Tabs.List aria-label={t('nav.community')} className="seg cz-tabs-list">
          {spaces.map(([value, label]) => <Tabs.Trigger key={value} value={value}>{label}</Tabs.Trigger>)}
        </Tabs.List>
        <Panel>
          <Tabs.Content value="notices" className="outline-none"><NoticesTab /></Tabs.Content>
          {community && <Tabs.Content value="discussion" className="outline-none"><DiscussionTab /></Tabs.Content>}
          {community && <Tabs.Content value="chat" className="outline-none"><ChatTab room={community.slug} /></Tabs.Content>}
        </Panel>
      </Tabs.Root>
    </Doc>
  );
}
