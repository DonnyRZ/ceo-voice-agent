export type Status = 'pending' | 'on_progress' | 'done';

interface SessionIdentity {
  id: string;
  name: string;
  email: string;
}

export interface MemberSessionUser extends SessionIdentity {
  role: 'member';
  divisionId: string;
  divisionName: string;
}

export interface SuperadminSessionUser extends SessionIdentity {
  role: 'superadmin';
  divisionId: null;
  divisionName: null;
}

export interface CeoSessionUser extends SessionIdentity {
  role: 'ceo';
  divisionId: null;
  divisionName: null;
}

export type SessionUser = MemberSessionUser | SuperadminSessionUser | CeoSessionUser;

export interface Member {
  id: string;
  name: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  status: Status;
  version: number;
  updatedAt: string;
  taskCount: number;
  doneCount: number;
  pendingCount: number;
  onProgressCount: number;
  latestUpdate: { date: string; description: string; taskTitle: string } | null;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  projectId: string;
  projectName: string;
  picId: string;
  picName: string;
  status: Status;
  version: number;
  updatedAt: string;
  latestUpdateDate: string | null;
  updateCount: number;
}

export interface PageResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
}
export interface TaskUpdate {
  id: string;
  date: string;
  description: string;
  status: Status;
  authorId: string | null;
  authorName: string;
  kind: 'work' | 'status' | 'imported';
  createdAt: string;
}
