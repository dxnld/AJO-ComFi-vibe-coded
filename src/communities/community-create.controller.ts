import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import { IsIn, IsInt, IsNumber, IsString, Max, Min, MinLength, MaxLength } from 'class-validator';
import { CommunityService } from './community.service';
import { JwtAuthGuard } from '../auth/jwt.guard';

class CreateAjoDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @IsNumber()
  @Min(500)
  contributionAmount!: number;

  @IsIn(['WEEKLY', 'BIWEEKLY', 'MONTHLY'])
  frequency!: string;

  @IsInt()
  @Min(2)
  @Max(1000)
  memberLimit!: number;

  @IsIn(['RANDOM', 'ADMIN_ASSIGNED'])
  payoutOrder!: string;

  @IsIn(['PUBLIC', 'PRIVATE'])
  visibility!: string;

  @IsInt()
  @Min(1)
  @Max(7)
  graceDays!: number;
}

@Controller('communities')
export class CommunityCreateController {
  constructor(private communities: CommunityService) {}

  @UseGuards(JwtAuthGuard)
  @Post()
  create(@Body() d: CreateAjoDto, @Req() req: any) {
    return this.communities.create(req.user.sub, d as any);
  }
}
