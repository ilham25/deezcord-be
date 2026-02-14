import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({
  cors: {
    origin: '*', // In production, specify your domain
  },
})
export class WebrtcGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  // Track which users are in which rooms: roomId -> Set of userIds
  private rooms: Map<string, Set<string>> = new Map();

  // Track socket ID to user ID mapping: socketId -> userId
  private userSockets: Map<string, string> = new Map();

  // Track user ID to socket ID mapping: userId -> socketId
  private socketUsers: Map<string, string> = new Map();

  handleConnection(client: Socket) {
    console.log(`✅ Client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    console.log(`❌ Client disconnected: ${client.id}`);

    const userId = this.userSockets.get(client.id);
    if (userId) {
      // Remove user from all rooms
      this.rooms.forEach((users, roomId) => {
        if (users.has(userId)) {
          users.delete(userId);
          console.log(`👋 User ${userId} left room ${roomId} (disconnect)`);

          // Notify others in the room
          client.to(roomId).emit('user-left', { peerId: userId });

          // Clean up empty rooms
          if (users.size === 0) {
            this.rooms.delete(roomId);
            console.log(`🗑️  Room ${roomId} deleted (empty)`);
          }
        }
      });

      this.userSockets.delete(client.id);
      this.socketUsers.delete(userId);
    }
  }

  @SubscribeMessage('join-room')
  handleJoinRoom(
    @MessageBody() data: { roomId: string; userId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const { roomId, userId } = data;

    console.log(`\n🚪 User ${userId} joining room ${roomId}`);

    // Store user-socket mapping
    this.userSockets.set(client.id, userId);
    this.socketUsers.set(userId, client.id);

    // Create room if it doesn't exist
    if (!this.rooms.has(roomId)) {
      this.rooms.set(roomId, new Set());
      console.log(`🆕 Created new room: ${roomId}`);
    }

    const room = this.rooms.get(roomId);

    // Get list of existing users BEFORE adding the new user
    const existingUsers = Array.from(room);

    // Join the Socket.IO room
    client.join(roomId);

    // Add new user to room
    room.add(userId);

    console.log(`📊 Room ${roomId} state:`);
    console.log(`   - Existing users: [${existingUsers.join(', ')}]`);
    console.log(`   - New user: ${userId}`);
    console.log(`   - Total users: ${room.size}`);

    // IMPORTANT: Only notify existing users about the new user
    // The new user will initiate connections to them
    if (existingUsers.length > 0) {
      console.log(`📢 Notifying new user ${userId} about existing users`);

      existingUsers.forEach((existingUserId) => {
        console.log(`   → Telling ${userId}: user ${existingUserId} is here`);
        // Tell the NEW user about EXISTING users
        client.emit('user-joined', {
          // userId: existingUserId,
          peerId: existingUserId,
        });
      });
    } else {
      console.log(`👤 ${userId} is the first user in the room`);
    }
  }

  @SubscribeMessage('leave-room')
  handleLeaveRoom(
    @MessageBody() data: { roomId: string; userId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const { roomId, userId } = data;

    console.log(`\n👋 User ${userId} leaving room ${roomId}`);

    client.leave(roomId);

    const room = this.rooms.get(roomId);
    if (room) {
      room.delete(userId);

      // Notify others that this user left
      client.to(roomId).emit('user-left', { peerId: userId });
      console.log(`📢 Notified room ${roomId} that ${userId} left`);

      // Clean up empty rooms
      if (room.size === 0) {
        this.rooms.delete(roomId);
        console.log(`🗑️  Room ${roomId} deleted (empty)`);
      } else {
        console.log(`📊 Room ${roomId} now has ${room.size} users`);
      }
    }

    this.userSockets.delete(client.id);
    this.socketUsers.delete(userId);
  }

  @SubscribeMessage('webrtc-offer')
  handleWebRtcOffer(
    @MessageBody() data: { offer: any; toUserId: string; fromUserId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const { offer, toUserId, fromUserId } = data;

    console.log(`\n📤 Relaying OFFER: ${fromUserId} → ${toUserId}`);

    // Find the target user's socket ID
    const targetSocketId = this.socketUsers.get(toUserId);

    if (targetSocketId) {
      const targetSocket = this.server.sockets.sockets.get(targetSocketId);

      if (targetSocket) {
        targetSocket.emit('webrtc-offer', {
          offer: offer,
          fromUserId: fromUserId,
        });
        console.log(`✅ Offer delivered to ${toUserId}`);
      } else {
        console.log(`❌ Socket not found for user ${toUserId}`);
      }
    } else {
      console.log(`❌ User ${toUserId} not found in socketUsers map`);
    }
  }

  @SubscribeMessage('webrtc-answer')
  handleWebRtcAnswer(
    @MessageBody() data: { answer: any; toUserId: string; fromUserId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const { answer, toUserId, fromUserId } = data;

    console.log(`\n📥 Relaying ANSWER: ${fromUserId} → ${toUserId}`);

    // Find the target user's socket ID
    const targetSocketId = this.socketUsers.get(toUserId);

    if (targetSocketId) {
      const targetSocket = this.server.sockets.sockets.get(targetSocketId);

      if (targetSocket) {
        targetSocket.emit('webrtc-answer', {
          answer: answer,
          fromUserId: fromUserId,
        });
        console.log(`✅ Answer delivered to ${toUserId}`);
      } else {
        console.log(`❌ Socket not found for user ${toUserId}`);
      }
    } else {
      console.log(`❌ User ${toUserId} not found in socketUsers map`);
    }
  }

  @SubscribeMessage('ice-candidate')
  handleIceCandidate(
    @MessageBody()
    data: { candidate: any; toUserId: string; fromUserId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const { candidate, toUserId, fromUserId } = data;

    console.log(`\n🧊 Relaying ICE: ${fromUserId} → ${toUserId}`);

    // Find the target user's socket ID
    const targetSocketId = this.socketUsers.get(toUserId);

    if (targetSocketId) {
      const targetSocket = this.server.sockets.sockets.get(targetSocketId);

      if (targetSocket) {
        targetSocket.emit('ice-candidate', {
          candidate: candidate,
          fromUserId: fromUserId,
        });
        console.log(`✅ ICE candidate delivered to ${toUserId}`);
      } else {
        console.log(`❌ Socket not found for user ${toUserId}`);
      }
    } else {
      console.log(`❌ User ${toUserId} not found in socketUsers map`);
    }
  }
}
