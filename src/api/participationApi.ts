import { canSubmitReadingLog, selectedEventId, eventQuery } from '../utils/eventSelection';
import type { MyParticipation } from '../types/participation';
import { ApiError, apiRequest } from './apiClient';

export async function getMyParticipations() {
  const participations = await apiRequest<MyParticipation[]>('/api/me/participations', {
    method: 'GET',
  });

  return participations ?? [];
}

export async function getCurrentParticipation(eventId = selectedEventId('personal')) {
  const participation = await apiRequest<MyParticipation>(
    `/api/me/participations/current${eventQuery(eventId)}`,
    { method: 'GET' },
  );

  if (!participation) {
    throw new ApiError(
      '현재 참가 정보를 확인할 수 없습니다.',
      200,
      'INVALID_CURRENT_PARTICIPATION_RESPONSE',
    );
  }

  return participation;
}

/** 공개 행사가 다음 회차로 바뀌어도, 접수 중인 본인 회차가 하나면 일지·서재를 계속 이용합니다. */
export async function getReadingLogParticipation() {
  const eventId = selectedEventId('personal');
  try {
    return await getCurrentParticipation(eventId);
  } catch (error) {
    if (
      eventId !== undefined ||
      !(error instanceof ApiError) ||
      error.code !== 'PARTICIPATION_NOT_FOUND'
    ) {
      throw error;
    }
    const open = (await getMyParticipations()).filter((item) => canSubmitReadingLog(item));
    if (open.length === 1) return open[0];
    throw error;
  }
}
