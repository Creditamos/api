import {
  Body,
  Controller,
  Delete,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator';
import { Scope } from '../../../common/decorators/scope.decorator';
import { CreateClassificationDto, UpdateClassificationDto } from '../dto/classification.dto';
import { ClassificationsService } from '../services/classifications.service';

@AdminAuth()
@Scope('clients:update')
@Controller('clients/classifications')
export class ClassificationsController {
  public constructor(private readonly classificationsService: ClassificationsService) {}

  @Post('classes')
  public createClass(@Body() createDto: CreateClassificationDto) {
    return this.classificationsService.createClass(createDto);
  }

  @Put('classes/:id')
  public async updateClass(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDto: UpdateClassificationDto,
  ) {
    const clientClass = await this.classificationsService.updateClass(id, updateDto);
    if (!clientClass) {
      throw new HttpException('Client class not found', HttpStatus.NOT_FOUND);
    }
    return clientClass;
  }

  @Delete('classes/:id')
  public async deactivateClass(@Param('id', ParseUUIDPipe) id: string) {
    const success = await this.classificationsService.deactivateClass(id);
    if (!success) {
      throw new HttpException('Client class not found', HttpStatus.NOT_FOUND);
    }
    return { message: 'Client class deactivated successfully' };
  }

  @Post(':classId/subclasses')
  public createSubclass(
    @Param('classId', ParseUUIDPipe) classId: string,
    @Body() createDto: CreateClassificationDto,
  ) {
    return this.classificationsService.createSubclass(classId, createDto);
  }

  @Put('subclasses/:id')
  public async updateSubclass(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDto: UpdateClassificationDto,
  ) {
    const subclass = await this.classificationsService.updateSubclass(id, updateDto);
    if (!subclass) {
      throw new HttpException('Client subclass not found', HttpStatus.NOT_FOUND);
    }
    return subclass;
  }

  @Delete('subclasses/:id')
  public async deactivateSubclass(@Param('id', ParseUUIDPipe) id: string) {
    const success = await this.classificationsService.deactivateSubclass(id);
    if (!success) {
      throw new HttpException('Client subclass not found', HttpStatus.NOT_FOUND);
    }
    return { message: 'Client subclass deactivated successfully' };
  }

  @Post('groups')
  public createGroup(@Body() createDto: CreateClassificationDto) {
    return this.classificationsService.createGroup(createDto);
  }

  @Put('groups/:id')
  public async updateGroup(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDto: UpdateClassificationDto,
  ) {
    const group = await this.classificationsService.updateGroup(id, updateDto);
    if (!group) {
      throw new HttpException('Client group not found', HttpStatus.NOT_FOUND);
    }
    return group;
  }

  @Delete('groups/:id')
  public async deactivateGroup(@Param('id', ParseUUIDPipe) id: string) {
    const success = await this.classificationsService.deactivateGroup(id);
    if (!success) {
      throw new HttpException('Client group not found', HttpStatus.NOT_FOUND);
    }
    return { message: 'Client group deactivated successfully' };
  }

  @Post(':groupId/subgroups')
  public createSubgroup(
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @Body() createDto: CreateClassificationDto,
  ) {
    return this.classificationsService.createSubgroup(groupId, createDto);
  }

  @Put('subgroups/:id')
  public async updateSubgroup(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDto: UpdateClassificationDto,
  ) {
    const subgroup = await this.classificationsService.updateSubgroup(id, updateDto);
    if (!subgroup) {
      throw new HttpException('Client subgroup not found', HttpStatus.NOT_FOUND);
    }
    return subgroup;
  }

  @Delete('subgroups/:id')
  public async deactivateSubgroup(@Param('id', ParseUUIDPipe) id: string) {
    const success = await this.classificationsService.deactivateSubgroup(id);
    if (!success) {
      throw new HttpException('Client subgroup not found', HttpStatus.NOT_FOUND);
    }
    return { message: 'Client subgroup deactivated successfully' };
  }
}
