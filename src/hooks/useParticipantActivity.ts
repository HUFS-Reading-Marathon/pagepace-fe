import { useEffect, useState } from 'react';
import { getApiErrorMessage } from '../api/apiClient';
import {
  getParticipantActivity,
  type ParticipantActivity,
} from '../api/adminParticipantActivityApi';

/** 참가 기록 하나의 독서일지·서평 이력을 불러옵니다. 참가 기록이 바뀌면 다시 조회합니다. */
export function useParticipantActivity(participationId: number | null) {
  const [activity, setActivity] = useState<ParticipantActivity | null>(null);
  const [loadedId, setLoadedId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (participationId === null) return;
    let current = true;
    getParticipantActivity(participationId)
      .then((data) => {
        if (!current) return;
        setActivity(data);
        setError('');
      })
      .catch((e) => {
        if (!current) return;
        setActivity(null);
        setError(getApiErrorMessage(e, '참가자 기록을 불러오지 못했습니다.'));
      })
      .finally(() => {
        if (current) setLoadedId(participationId);
      });
    return () => {
      current = false;
    };
  }, [participationId, refresh]);
  const loading = participationId !== null && loadedId !== participationId;
  return {
    activity:
      loading || activity?.participant.participationId !== participationId ? null : activity,
    loading,
    error: loading ? '' : error,
    reload: () => {
      setLoadedId(null);
      setRefresh((n) => n + 1);
    },
  };
}
