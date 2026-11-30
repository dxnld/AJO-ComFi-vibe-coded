import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { NeonService } from './neon.service';

class NeonExchangeDto {
  @IsOptional()
  @IsString()
  token?: string;
}

class UploadObjectDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  filename!: string;

  @IsOptional()
  @IsString()
  contentType?: string;

  @IsString()
  @MinLength(1)
  dataBase64!: string;
}

class AiCompleteDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  prompt!: string;

  @IsOptional()
  @IsString()
  model?: string;
}

@Controller()
export class NeonController {
  constructor(private neon: NeonService) {}

  @Get('neon/config')
  config() {
    return this.neon.getPublicConfig();
  }

  @Get('neon/health')
  health() {
    return this.neon.healthSummary();
  }

  @Post('auth/neon-exchange')
  exchangeNeonAuth(
    @Body() body: NeonExchangeDto,
    @Headers('authorization') authHeader?: string,
  ) {
    const bearer =
      authHeader && authHeader.toLowerCase().startsWith('bearer ')
        ? authHeader.slice(7).trim()
        : undefined;
    const token = body.token || bearer;
    if (!token) {
      throw new BadRequestException('Neon Auth bearer token is required');
    }
    return this.neon.exchangeNeonAuthToken(token);
  }

  @UseGuards(JwtAuthGuard)
  @Post('storage/uploads')
  uploadObject(@Body() body: UploadObjectDto, @Req() req: any) {
    return this.neon.uploadUserObject(
      req.user.sub,
      body.filename,
      body.contentType || 'application/octet-stream',
      body.dataBase64,
    );
  }

  @UseGuards(JwtAuthGuard)
  @Get('storage/uploads')
  listObjects(@Req() req: any) {
    return this.neon.listUserObjects(req.user.sub);
  }

  @UseGuards(JwtAuthGuard)
  @Get('storage/presign')
  presignObject(@Query('key') key: string, @Req() req: any) {
    if (!key) {
      throw new BadRequestException('key query parameter is required');
    }
    return this.neon.presignUserObject(req.user.sub, key);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('storage/uploads')
  deleteObject(@Query('key') key: string, @Req() req: any) {
    if (!key) {
      throw new BadRequestException('key query parameter is required');
    }
    return this.neon.deleteUserObject(req.user.sub, key);
  }

  @UseGuards(JwtAuthGuard)
  @Get('neon/ai/models')
  aiModels() {
    return this.neon.listAiModels();
  }

  @UseGuards(JwtAuthGuard)
  @Post('neon/ai/complete')
  aiComplete(@Body() body: AiCompleteDto) {
    return this.neon.aiComplete(body.prompt, body.model);
  }

  @UseGuards(JwtAuthGuard)
  @Post('realtime/circles/:communityId/seal')
  sealCircleMessages(
    @Param('communityId') communityId: string,
    @Req() req: any,
  ) {
    return this.neon.sealCircleMessagesQuery(req.user.sub, communityId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('realtime/wallet/seal')
  sealWallet(@Req() req: any) {
    return this.neon.sealWalletQuery(req.user.sub);
  }
}
