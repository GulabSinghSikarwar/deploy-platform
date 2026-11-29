import { api } from './client'
import type { Project, Deployment, CreateProjectInput, DeployResponse, EnvVar } from '../types'

export const projectsApi = {
  list: () => api.get<Project[]>('/projects'),
  get: (id: string) => api.get<Project>(`/projects/${id}`),
  create: (data: CreateProjectInput) => api.post<Project>('/projects', data),
  update: (id: string, data: Partial<CreateProjectInput>) =>
    api.patch<Project>(`/projects/${id}`, data),
  delete: (id: string) => api.delete(`/projects/${id}`),
  deployments: (projectId: string) =>
    api.get<Deployment[]>(`/projects/${projectId}/deployments`),
  deploy: (projectId: string) =>
    api.post<DeployResponse>(`/projects/${projectId}/deploy`),
  cancelDeployment: (deploymentId: string) =>
    api.post(`/deployments/${deploymentId}/cancel`),
  getDeployment: (id: string) => api.get<Deployment>(`/deployments/${id}`),
  envVars: (projectId: string) => api.get<EnvVar[]>(`/projects/${projectId}/env-vars`),
  createEnvVar: (projectId: string, data: { key: string; value: string; scope?: string }) =>
    api.post<EnvVar>(`/projects/${projectId}/env-vars`, data),
  deleteEnvVar: (projectId: string, envVarId: string) =>
    api.delete(`/projects/${projectId}/env-vars/${envVarId}`),
}

export const authApi = {
  me: () => api.get<{ user: import('../types').User }>('/auth/me'),
  logout: () => api.post('/auth/logout'),
  githubLoginUrl: () => `${import.meta.env.VITE_API_URL ?? '/api'}/auth/github`,
}
