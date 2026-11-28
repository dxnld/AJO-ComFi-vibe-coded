import { Body, Controller, ForbiddenException, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { MessageService } from './message.service';
import { JwtAuthGuard } from '../auth/jwt.guard';

@Controller('communities')
export class MessageController {
  constructor(private messages: MessageService) {}

  @UseGuards(JwtAuthGuard)
  @Post(':communityId/messages/:userId')
  send(
    @Param('communityId') communityId: string,
    @Param('userId') userId: string,
    @Body('content') content: string,
    @Req() req: any,
  ) {
    if (req.user.sub !== userId) {
      throw new ForbiddenException('You can only send messages as yourself');
    }
    return this.messages.send(communityId, userId, content);
  }

  @UseGuards(JwtAuthGuard)
  @Get(':communityId/messages')
  findAll(@Param('communityId') communityId: string) {
    return this.messages.findByCommunity(communityId);
  }
}
