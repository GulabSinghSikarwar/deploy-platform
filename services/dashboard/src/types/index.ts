export type DeploymentStatus =
  | 'queued'
  | 'building'
  | 'uploading'
  | 'live'
  | 'failed'
  | 'canceled'

export interface User {
  id: string
  github_id: string
  email: string
  name?: string
  avatar_url?: string
  created_at: string
}

export interface Project {
  id: string
  user_id: string
  name: string
  repo_url: string
  branch: string
  build_command?: string
  install_command?: string
  output_dir?: string
  root_directory?: string
  node_version?: string
  created_at: string
  latest_deployment?: Deployment
}

export interface Deployment {
  id: string
  project_id: string
  status: DeploymentStatus
  commit_sha?: string
  commit_message?: string
  commit_author?: string
  url?: string
  error?: string
  started_at?: string
  finished_at?: string
  created_at: string
}

export interface EnvVar {
  id: string
  project_id: string
  key: string
  scope: 'production' | 'preview' | 'all'
  created_at: string
}

export interface CreateProjectInput {
  name: string
  repo_url: string
  branch?: string
  build_command?: string
  install_command?: string
  output_dir?: string
  root_directory?: string
  node_version?: string
}

export interface DeployResponse {
  id: string
  status: DeploymentStatus
}
