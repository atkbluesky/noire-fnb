/**
 * Ma trận giờ vào × thứ và cơ cấu thanh toán theo THÁNG × CỬA HÀNG.
 * Cố ý KHÔNG nằm trong `HUB_DATA`: chỉ M3 Công suất dùng — Rollup gói vào chunk của M3.
 */
import { CapacityBundle } from '../types/hub';

/** A1: rỗng cho tới khi src/data/private.ts nạp phần `biz` (sau đăng nhập). */
export const CAPACITY = {} as CapacityBundle;
