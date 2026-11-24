export type Role = 'USUARIO' | 'ADMINISTRADOR';
export type ResourceType = 'TEMA' | 'COMENTARIO';
export interface Credential {
  salt: string;
  hash: string;
}
export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  credential: Credential;
}
export interface Category {
  id: number;
  name: string;
  icon: string;
  description: string;
}
export interface Topic {
  id: number;
  title: string;
  content: string;
  categoryId: number;
  authorId: number;
  createdAt: string;
  updatedAt?: string;
}
export interface Comment {
  id: number;
  topicId: number;
  authorId: number;
  content: string;
  createdAt: string;
  updatedAt?: string;
}
export interface Decision {
  id: number;
  type: ResourceType;
  resourceId: number;
  banned: boolean;
  reason: string;
  adminId: number;
  date: string;
}
export interface ForumState {
  version: 1;
  users: User[];
  categories: Category[];
  topics: Topic[];
  comments: Comment[];
  decisions: Decision[];
}
export interface StoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
export interface Registration {
  name: string;
  email: string;
  password: string;
}
export interface UserInput {
  name: string;
  email: string;
  role: Role;
  password?: string;
}
export interface TopicInput {
  title: string;
  content: string;
  categoryId: number;
}
