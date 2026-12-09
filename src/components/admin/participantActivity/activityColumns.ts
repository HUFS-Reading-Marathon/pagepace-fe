import { distributeWidths } from '../table/tableColumns';
import type { ActivityColumn } from '../../../types/participantActivity';

export type ActivityColumnWidths = Record<ActivityColumn, number>;

// 참가자 명단 표와 같은 방식: 좁은 화면/넓은 화면 기준 폭으로 남는 폭을 나눕니다.
const REFERENCE_WIDTHS: Record<ActivityColumn, readonly [number, number]> = {
  title: [150, 260],
  author: [96, 150],
  publisher: [84, 120],
  approved: [92, 110],
  review: [64, 80],
  submittedAt: [132, 150],
  pages: [60, 72],
  status: [76, 110],
};
export const ACTIVITY_MIN_WIDTH: ActivityColumnWidths = {
  title: 80,
  author: 58,
  publisher: 58,
  approved: 72,
  review: 52,
  submittedAt: 96,
  pages: 52,
  status: 58,
};
export const ACTIVITY_COLUMN_KEYS = Object.keys(REFERENCE_WIDTHS) as ActivityColumn[];

export function defaultActivityWidths(viewportWidth: number): ActivityColumnWidths {
  return distributeWidths(ACTIVITY_COLUMN_KEYS, viewportWidth, REFERENCE_WIDTHS);
}
