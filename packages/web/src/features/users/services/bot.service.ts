import apiClient from '@/lib/api-client.lib'
import type {
  CreateBotRequestDto,
  CreateBotResponseDto,
  GetBotListResponseDto,
  GetBotDetailResponseDto,
  UpdateBotRequestDto,
  GetBotCommandsResponseDto,
  GetBotEventsResponseDto,
  BotPersonaDto,
} from '@/features/users/dtos/bot.dto'

export class BotService {
  async createBot(dto: CreateBotRequestDto): Promise<CreateBotResponseDto> {
    // Vite's dev proxy (vite.config.ts server.proxy) forwards /api/* to Express at
    // localhost:3000 — no explicit baseURL needed. Production deploys behind the same
    // origin reverse proxy so same-origin behaviour holds without extra config.
    const response = await apiClient.post<CreateBotResponseDto>(
      '/api/v1/bots',
      dto,
    )
    return response.data
  }

  async getBot(id: string): Promise<GetBotDetailResponseDto> {
    const response = await apiClient.get<GetBotDetailResponseDto>(
      `/api/v1/bots/${id}`,
    )
    return response.data
  }

  async updateBot(
    id: string,
    dto: UpdateBotRequestDto,
  ): Promise<GetBotDetailResponseDto> {
    const response = await apiClient.put<GetBotDetailResponseDto>(
      `/api/v1/bots/${id}`,
      dto,
    )
    return response.data
  }

  // Auth is cookie-based (credentials: 'include' set in ApiClient), so no
  // explicit token header is needed — the session cookie travels automatically.
  async listBots(): Promise<GetBotListResponseDto> {
    const response = await apiClient.get<GetBotListResponseDto>('/api/v1/bots')
    return response.data
  }

  // Commands toggle — reads and mutates bot_session_commands rows for this session
  async getCommands(
    sessionId: string,
    page = 1,
    limit = 12,
    search = '',
  ): Promise<GetBotCommandsResponseDto> {
    const response = await apiClient.get<GetBotCommandsResponseDto>(
      `/api/v1/bots/${sessionId}/commands`,
      { params: { page, limit, search } },
    )
    return response.data
  }

  async toggleCommand(
    sessionId: string,
    commandName: string,
    isEnable: boolean,
  ): Promise<void> {
    await apiClient.put(`/api/v1/bots/${sessionId}/commands/${commandName}`, {
      isEnable,
    })
  }

  // Events toggle — reads and mutates bot_session_events rows for this session
  async getEvents(
    sessionId: string,
    page = 1,
    limit = 12,
    search = '',
  ): Promise<GetBotEventsResponseDto> {
    const response = await apiClient.get<GetBotEventsResponseDto>(
      `/api/v1/bots/${sessionId}/events`,
      { params: { page, limit, search } },
    )
    return response.data
  }

  async toggleEvent(
    sessionId: string,
    eventName: string,
    isEnable: boolean,
  ): Promise<void> {
    await apiClient.put(`/api/v1/bots/${sessionId}/events/${eventName}`, {
      isEnable,
    })
  }

  async startBot(id: string): Promise<void> {
    await apiClient.post(`/api/v1/bots/${id}/start`)
  }

  async stopBot(id: string): Promise<void> {
    await apiClient.post(`/api/v1/bots/${id}/stop`)
  }

  async restartBot(id: string): Promise<void> {
    await apiClient.post(`/api/v1/bots/${id}/restart`)
  }

  // Fetches the in-memory ANSI log history for this session via HTTP.
  // Returns at most 100 buffered entries (log-relay's MAX_HISTORY sliding window).
  // History resets on process restart — the endpoint returns [] on a cold start.
  async getLogs(sessionId: string): Promise<{ entries: string[] }> {
    const response = await apiClient.get<{ entries: string[] }>(
      `/api/v1/bots/${sessionId}/logs`,
    )
    return response.data
  }

  // Permanently deletes the bot session and all its associated data server-side.
  async deleteBot(id: string): Promise<void> {
    await apiClient.delete(`/api/v1/bots/${id}`)
  }
  async getWhatsAppAuth(id: string): Promise<{ attemptId: string; status: string; qr?: string; pairingCode?: string; error?: string }> {
    const response = await apiClient.get<{ attemptId: string; status: string; qr?: string; pairingCode?: string; error?: string }>(`/api/v1/bots/${id}/whatsapp-auth`)
    return response.data
  }
  async requestWhatsAppPairingCode(id: string, attemptId: string, phoneNumber: string): Promise<{ pairingCode: string }> {
    const response = await apiClient.post<{ pairingCode: string }>(`/api/v1/bots/${id}/whatsapp-auth/pairing-code`, { attemptId, phoneNumber })
    return response.data
  }

  async getWhatsAppGroups(id: string): Promise<{
    groups: Array<{ id: string; name: string; participantCount: number; participants: string[] }>
  }> {
    const response = await apiClient.get<{
      groups: Array<{ id: string; name: string; participantCount: number; participants: string[] }>
    }>(`/api/v1/bots/${id}/whatsapp/groups`)
    return response.data
  }

  async getWhatsAppInbox(id: string, limit = 100): Promise<{
    messages: Array<{
      id: string
      chatId: string
      senderId: string
      senderName: string
      direction: 'incoming' | 'outgoing'
      text: string
      messageType: string
      timestamp: number
      isGroup: boolean
    }>
  }> {
    const response = await apiClient.get<{
      messages: Array<{
        id: string
        chatId: string
        senderId: string
        senderName: string
        direction: 'incoming' | 'outgoing'
        text: string
        messageType: string
        timestamp: number
        isGroup: boolean
      }>
    }>(`/api/v1/bots/${id}/whatsapp/inbox`, { params: { limit } })
    return response.data
  }

  async getWhatsAppStatus(id: string): Promise<{
    status: string
    mode: 'bot' | 'convo' | 'both'
    remotePaused: boolean
    ownerControl: {
      paused: boolean
      ownerPhone: string | null
    }
    convo: {
      running: boolean
      targetId: string
      messages: string[]
      delayMs: number
      loop: boolean
      maxMessages: number
      sentCount: number
      nextIndex: number
    } | null
    convoConfig: {
      targetId: string
      namePrefix: string
      messages: string[]
      delaySeconds: number
      loop: boolean
      maxMessages: number
    } | null
  }> {
    const response = await apiClient.get<{
      status: string
      mode: 'bot' | 'convo' | 'both'
      remotePaused: boolean
      ownerControl: {
        paused: boolean
        ownerPhone: string | null
      }
      convo: {
        running: boolean
        targetId: string
        messages: string[]
        delayMs: number
        loop: boolean
        maxMessages: number
        sentCount: number
        nextIndex: number
      } | null
      convoConfig: {
        targetId: string
        namePrefix: string
        messages: string[]
        delaySeconds: number
        loop: boolean
        maxMessages: number
      } | null
    }>(`/api/v1/bots/${id}/whatsapp/status`)
    return response.data
  }

  async saveWhatsAppConvoConfig(id: string, config: {
    targetId: string
    namePrefix: string
    messages: string[]
    delaySeconds: number
    loop: boolean
    maxMessages: number
  }): Promise<{ config: typeof config }> {
    const response = await apiClient.put<{ config: typeof config }>(
      `/api/v1/bots/${id}/whatsapp/convo/config`,
      config,
    )
    return response.data
  }

  async setWhatsAppMode(id: string, mode: 'bot' | 'convo' | 'both'): Promise<void> {
    await apiClient.put(`/api/v1/bots/${id}/whatsapp/mode`, { mode })
  }

  async sendWhatsAppMessage(id: string, dto: {
    targetId: string
    message: string
    replyToMessageId?: string
  }): Promise<{ sent: { id: string; chatId: string } }> {
    const response = await apiClient.post<{ sent: { id: string; chatId: string } }>(
      `/api/v1/bots/${id}/whatsapp/send`,
      dto,
    )
    return response.data
  }

  async startWhatsAppConvo(id: string, dto: {
    targetId: string
    messages: string[]
    delaySeconds: number
    loop: boolean
    maxMessages: number
  }): Promise<void> {
    await apiClient.post(`/api/v1/bots/${id}/whatsapp/convo/start`, dto)
  }

  async stopWhatsAppConvo(id: string): Promise<void> {
    await apiClient.post(`/api/v1/bots/${id}/whatsapp/convo/stop`)
  }

  async getPersona(sessionId: string): Promise<BotPersonaDto> {
    const response = await apiClient.get<BotPersonaDto>(
      `/api/v1/bots/${sessionId}/persona`,
    )
    return response.data
  }

  async updatePersona(sessionId: string, dto: Partial<BotPersonaDto>): Promise<BotPersonaDto> {
    const response = await apiClient.put<BotPersonaDto>(
      `/api/v1/bots/${sessionId}/persona`,
      dto,
    )
    return response.data
  }
}

export const botService = new BotService()
export default botService
